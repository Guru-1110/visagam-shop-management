// The customer's statement: every bill and payment, with the balance after each one.
import test from "node:test";
import assert from "node:assert/strict";
import { statementOf } from "../src/statement.js";
import { dues } from "../src/reminders.js";
import { dayOf, shop } from "./support/ledger-shop.mjs";
const lines = (s, customer, from) =>
  statementOf(s.data, customer, from).lines.map((l) => [l.kind, l.change, l.balance]);
// What the ledger itself says: unpaid bills less the money the customer has with the shop.
const owed = (s, customer) =>
  Object.values(s.data.loads).filter((l) => l.customer === customer).reduce((n, l) => n + l.due, 0) -
  Object.values(s.data.receipts).filter((r) => r.customer === customer && r.verified).reduce((n, r) => n + r.available, 0);

test("bills add, payments take away, and each line shows the balance after it", async () => {
  const s = await shop();
  await s.run("opening", {
    kind: "Customer due", ref: "OLD-1", subject: "Regular", amount: 50000, dueDate: dayOf(1), ownerSign: "x", accountant: "y",
  });
  const b = await s.bill(5, { customer: "Regular", payLater: true, paid: 100000 });
  s.goTo(2);
  const upi = await s.cash(200000, { mode: "UPI", bankRef: "77", target: b.load });
  assert.deepEqual(lines(s, "Regular"), [
    ["old", 50000, 50000], ["bill", 500000, 550000], ["payment", -100000, 450000], ["checking", 0, 450000],
  ]);
  assert.equal(statementOf(s.data, "Regular").checking, 200000, "shown as being verified, not as paid");
  await s.run("verify", { ref: upi.id });
  assert.deepEqual(lines(s, "Regular").at(-1), ["payment", -200000, 250000]);
  assert.equal(statementOf(s.data, "Regular").balance, dues(s.data, dayOf(2))[0].due);
  assert.deepEqual(statementOf(s.data, "Nobody").lines, []);
});
test("corrections are new lines on their own day; money that never came changes nothing", async () => {
  const s = await shop();
  const b = await s.bill(5, { customer: "Regular", payLater: true }),
    c = await s.bill(2, { customer: "Regular", payLater: true }),
    wrong = await s.cash(100000),
    lost = await s.cash(300000, { mode: "UPI", target: b.load });
  s.goTo(3);
  await s.run("reverseReceipt", { ref: wrong.id, reason: "Typed twice" });
  await s.run("notReceived", { ref: lost.id });
  await s.run("writeoff", { ref: b.load, amount: 50000, reason: "Old customer" });
  await s.run("cancelBill", { ref: c.load, reason: "Wrong" });
  const got = statementOf(s.data, "Regular").lines;
  assert.deepEqual(got.map((l) => [l.day, l.kind, l.change]), [
    [dayOf(1), "bill", 500000], [dayOf(1), "bill", 200000], [dayOf(1), "payment", -100000], [dayOf(1), "missing", 0],
    [dayOf(3), "reversed", 100000], [dayOf(3), "writeoff", -50000], [dayOf(3), "cancelled", -200000],
  ]);
  assert.equal(got.at(-1).balance, 450000);
  assert.equal(owed(s, "Regular"), 450000);
});
test("an advance is shown below zero, and money given back is a line", async () => {
  const s = await shop();
  const r = await s.cash(100000);
  s.goTo(2);
  await s.run("refund", { ref: r.id, amount: 40000, reason: "Asked" });
  assert.deepEqual(lines(s, "Regular"), [["payment", -100000, -100000], ["refund", 40000, -60000]]);
  await s.bill(3, { customer: "Regular", payLater: true });
  assert.equal(statementOf(s.data, "Regular").balance, 240000);
});
test("from a chosen date, the earlier lines become the balance brought forward", async () => {
  const s = await shop();
  await s.bill(5, { customer: "Regular", payLater: true });
  s.goTo(3);
  await s.cash(100000);
  const { opening, lines: list, balance } = statementOf(s.data, "Regular", dayOf(3));
  assert.deepEqual([opening, list.length, list[0].balance, balance], [500000, 1, 400000, 400000]);
  assert.equal(statementOf(s.data, "Regular", dayOf(1)).opening, 0);
});
test("the last balance is always what the ledger says, whatever was entered", async () => {
  let seed = 7;
  // The same made-up numbers every time (mulberry32).
  const random = (n) => {
    let x = (seed = (seed + 0x6d2b79f5) | 0);
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) % n;
  };
  const s = await shop();
  const loads = [], receipts = [], kinds = {};
  for (let i = 0; i < 220; i++) {
    if (i % 40 === 39) s.goTo(1 + (i + 1) / 40);
    const pick = (list) => list[random(list.length)],
      ways = [
        async () => loads.push((await s.bill(1 + random(9), { customer: "Regular", payLater: true, ...(random(3) ? {} : { digital: 100000 }) })).load),
        async () => receipts.push((await s.cash(1000 * (1 + random(500)), random(2) ? {} : { mode: "UPI" })).id),
        async () => s.run("verify", { ref: pick(receipts), again: true }),
        async () => s.run("notReceived", { ref: pick(receipts) }),
        async () => s.run("reverseReceipt", { ref: pick(receipts), reason: "x" }),
        async () => s.run("refund", { ref: pick(receipts), amount: 1000 * (1 + random(50)), reason: "x" }),
        async () => s.run("writeoff", { ref: pick(loads), amount: 1000 * (1 + random(50)), reason: "x" }),
        async () => s.run("cancelBill", { ref: pick(loads), reason: "x" }),
      ],
      // First only payments and refunds, so there is an advance to give back.
      n = i < 30 ? [1, 5][i % 2] : random(ways.length);
    // An action that the rules refuse changes nothing.
    await ways[n]().then(() => (kinds[n] = 1), () => {});
    assert.equal(statementOf(s.data, "Regular").balance, owed(s, "Regular"), "after action " + i);
  }
  assert.deepEqual(Object.keys(kinds), ["0", "1", "2", "3", "4", "5", "6", "7"], "every kind of entry was used");
});

// UPI and Bank money: it counts only after the owner or deputy has found it in the bank.
import test from "node:test";
import assert from "node:assert/strict";
import { collectedOn, memoryStore, viewFor } from "../functions/ledger.js";
import { billsOf, billStatus, creditGivenOn, deliveryFor, unverified, usedNumber } from "../src/bills.js";
import { dues, messageFor } from "../src/reminders.js";
import { dayOf, shop } from "./support/ledger-shop.mjs";
const week = "2026-12-14";
const bank = (r) => r.id + "-bank";
const states = (s, load) => [deliveryFor(s.data, s.data.loads[load]), billStatus(s.data, s.data.loads[load]), s.due(load)];

test("every UPI or Bank payment starts as not verified, on a new bill and on old dues, from anyone", async () => {
  const s = await shop();
  const b = await s.bill(5, { digital: 500000, verified: true });
  await s.run("assignCollector", { customer: "Regular", collector: "driver" });
  await s.bill(9, { customer: "Regular", payLater: true });
  const old = [
    await s.cash(100000, { mode: "UPI", bankRef: "A1", verified: true }),
    await s.cash(100000, { mode: "Bank", bankRef: "A2" }, s.who.owner),
    await s.cash(100000, { mode: "UPI", bankRef: "A3" }, s.who.driver),
  ];
  for (const id of [bank(b), ...old.map((r) => r.id)]) assert.equal(s.receipt(id).verified, false);
  assert.deepEqual([s.due(b.load), s.drawer, collectedOn(s.data, dayOf(1))], [500000, 0, 0]);
  const row = dues(s.data, dayOf(1)).find((x) => x.id === "Regular");
  assert.deepEqual([row.due, row.checking], [900000, 300000], "it is still owed, and shown as being verified");
  assert.match(messageFor(s.data, { kind: "due", customer: "Regular" }, { today: dayOf(1), shop: "Shop" }).text, /சரிபார்ப்பில் உள்ளது: ₹3,000/);
  // Cash needs no checking here. It is counted when the day is closed.
  const cash = await s.cash(50000);
  assert.deepEqual([s.receipt(cash.id).verified, s.drawer], [true, 50000]);
});
test("only the owner or the deputy can say Verified or Not received", async () => {
  const s = await shop();
  for (const [i, role] of ["owner", "deputy"].entries()) {
    const a = await s.bill(1, { customer: "Buyer " + i, digital: 100000 }),
      b = await s.bill(1, { customer: "Buyer " + i, digital: 100000 });
    for (const other of ["cashier", "driver"])
      for (const type of ["verify", "notReceived", "allowDelivery"])
        await assert.rejects(s.run(type, { ref: bank(a) }, s.who[other]), /role/, other + " " + type);
    // One tap: nothing has to be typed.
    await s.run("verify", { ref: bank(a) }, s.who[role]);
    await s.run("notReceived", { ref: bank(b) }, s.who[role]);
    assert.deepEqual([s.due(a.load), s.receipt(bank(a)).verifiedBy], [0, role]);
    assert.deepEqual([s.due(b.load), s.receipt(bank(b)).decidedBy, s.receipt(bank(b)).notReceived], [100000, role, true]);
    for (const x of [a, b])
      for (const type of ["verify", "notReceived"]) await assert.rejects(s.run(type, { ref: bank(x) }, s.who[role]));
  }
  const cash = await s.cash(100);
  await assert.rejects(s.run("notReceived", { ref: cash.id }), /UPI or Bank/);
  await assert.rejects(s.run("verify", { ref: cash.id }), /verified/);
  assert.deepEqual(unverified(s.data), []);
});
test("delivery waits until the payment is verified, whatever the customer's limit is", async () => {
  const s = await shop();
  await s.run("customer", { customer: "Regular", limit: 900000000, phone: "9000000000" });
  const b = await s.bill(5, { customer: "Regular", digital: 300000, paid: 200000 });
  assert.deepEqual(states(s, b.load), ["hold", "Not verified", 300000]);
  await assert.rejects(s.send(b.load), /not verified/);
  const offline = await s.send(b.load, { event: { offline: true } });
  assert.deepEqual([offline.status, s.data.loads[b.load].dispatched], ["review", undefined]);
  await s.run("verify", { ref: bank(b) }, s.who.deputy);
  assert.deepEqual(states(s, b.load), ["clear", "Paid", 0]);
  assert.equal((await s.send(b.load)).status, "posted");
  // Another bill of the same customer was never on hold.
  const c = await s.bill(1, { customer: "Regular", payLater: true });
  assert.equal((await s.send(c.load)).status, "posted");
});
test("the owner can let goods leave before the payment is verified", async () => {
  const s = await shop();
  assert.equal(s.data.settings.shop.holdDelivery, true);
  const p = { scope: "Pilot", stage: "2", holdDelivery: false };
  await assert.rejects(s.run("policy", p, s.who.deputy), /role/);
  await s.run("policy", p);
  await s.run("policy", { scope: "Pilot", stage: "2" }, s.who.owner, { event: { format: 2 } });
  assert.equal(s.data.settings.shop.holdDelivery, false, "an older app keeps the choice");
  const b = await s.bill(5, { digital: 500000 });
  assert.deepEqual(states(s, b.load), ["warn", "Not verified", 500000]);
  assert.equal((await s.send(b.load)).status, "posted");
  // Money that never came is another matter.
  await s.run("notReceived", { ref: bank(b) });
  await assert.rejects(s.send(b.load), /not received/);
});
test("not received: the bill stays unpaid and on hold until it is paid another way", async () => {
  const s = await shop();
  const b = await s.bill(5, { digital: 500000 });
  await s.run("notReceived", { ref: bank(b) }, s.who.deputy);
  assert.deepEqual(states(s, b.load), ["unpaid", "Due", 500000]);
  assert.equal(billsOf(s.data).length, 1);
  await assert.rejects(s.send(b.load), /not received/);
  assert.equal((await s.send(b.load, { event: { offline: true } })).status, "review");
  // UPI again: it waits for the owner again.
  const again = await s.cash(300000, { customer: "New person", target: b.load, mode: "UPI" });
  assert.equal(deliveryFor(s.data, s.data.loads[b.load]), "hold");
  await s.run("verify", { ref: again.id });
  assert.deepEqual(states(s, b.load), ["unpaid", "Partial", 200000]);
  await s.cash(200000, { customer: "New person", target: b.load });
  assert.deepEqual(states(s, b.load), ["clear", "Paid", 0]);
  assert.equal((await s.send(b.load)).status, "posted");
});
test("not received: the deputy can allow the bill on credit, and it is in the day's credit", async () => {
  const s = await shop();
  const b = await s.bill(5, { digital: 300000, payLater: true, phone: "9876500001" }),
    c = await s.bill(2, { customer: "No phone", digital: 200000 });
  assert.deepEqual(creditGivenOn(s.data, dayOf(1)).map((x) => x.amount), [200000]);
  await s.run("notReceived", { ref: bank(b) });
  s.goTo(2);
  await s.run("allowDelivery", { ref: b.load, dueDate: "2026-12-20" }, s.who.deputy);
  const balances = () => [1, 2].map((n) => creditGivenOn(s.data, dayOf(n))[0].stillToPay);
  assert.deepEqual(balances(), [200000, 300000]);
  await s.cash(100000, { customer: "New person", target: b.load });
  assert.deepEqual(balances(), [200000, 200000]);
  assert.equal(deliveryFor(s.data, s.data.loads[b.load]), "clear");
  assert.deepEqual(creditGivenOn(s.data, dayOf(2)).map((x) => [x.customer, x.amount, x.dueDate, x.by]), [["New person", 300000, "2026-12-20", "deputy"]]);
  assert.equal((await s.send(b.load)).status, "posted");
  await assert.rejects(s.run("allowDelivery", { ref: c.load, dueDate: week }, s.who.deputy), /phone/i);
});
test("old dues paid by UPI that never came are owed as before", async () => {
  const s = await shop();
  const b = await s.bill(4, { customer: "Regular", payLater: true });
  const r = await s.cash(400000, { mode: "UPI", target: b.load });
  assert.equal(deliveryFor(s.data, s.data.loads[b.load]), "clear", "this bill was given on credit before");
  await s.run("notReceived", { ref: r.id }, s.who.deputy);
  assert.deepEqual([s.due(b.load), s.drawer, unverified(s.data).length], [400000, 0, 0]);
  assert.equal(messageFor(s.data, { kind: "paid", ref: r.id }, { today: dayOf(1), shop: "Shop" }).problem, "This receipt was reversed");
});
test("the UPI number is optional, and the same number twice is a warning and never lost", async () => {
  const s = await shop();
  const none = await s.bill(1, { digital: 100000, bankRef: undefined }),
    first = await s.bill(1, { customer: "B", digital: 100000, bankRef: "4321 8765" });
  assert.deepEqual([none.status, s.receipt(bank(none)).bankRef, s.receipt(bank(none)).sameRef], ["posted", "", undefined]);
  // Spaces and small letters do not hide a number that was used before.
  assert.equal(usedNumber(s.data, [], " 43218765 ").id, bank(first));
  assert.equal(usedNumber(s.data, [{ id: "q", type: "sale", p: { bankRef: "ab 12", customer: "X" } }], "AB12").id, "q");
  assert.equal(usedNumber(s.data, [], ""), undefined);
  const twice = await s.bill(1, { customer: "C", digital: 100000, bankRef: "43218765" }),
    offline = await s.cash(100, { mode: "UPI", bankRef: "43218765" }, s.who.cashier, { event: { offline: true } });
  assert.deepEqual([twice.status, offline.status], ["posted", "posted"]);
  assert.equal(s.receipt(bank(twice)).sameRef, bank(first));
  // The owner says yes twice before the same number counts a second time.
  await s.run("verify", { ref: bank(first) });
  await assert.rejects(s.run("verify", { ref: bank(twice) }), /used before/);
  await s.run("verify", { ref: bank(twice), again: true });
  await s.run("notReceived", { ref: offline.id });
  assert.deepEqual([s.due(first.load), s.due(twice.load)], [0, 0]);
  // A wrong receipt frees its number.
  const wrong = await s.bill(1, { customer: "D", digital: 100000, bankRef: "77" });
  await s.run("notReceived", { ref: bank(wrong) });
  const right = await s.bill(1, { customer: "D", digital: 100000, bankRef: "77" });
  assert.equal(s.receipt(bank(right)).sameRef, undefined);
  await s.run("verify", { ref: bank(right) });
});
test("a waiting bill whose UPI money never came asks for the whole amount", async () => {
  const s = await shop({ askOwner: true });
  const w = await s.bill(10, { digital: 400000, payLater: true, phone: "9876500001" });
  await s.run("notReceived", { ref: bank(w) }, s.who.deputy);
  await assert.rejects(s.run("approveBill", { ref: w.id, amount: 600000 }), /changed/);
  await s.run("approveBill", { ref: w.id, amount: 1000000 });
  assert.deepEqual([s.due(w.load), deliveryFor(s.data, s.data.loads[w.load])], [1000000, "clear"]);
});
test("a deputy checks payments without seeing phone numbers", async () => {
  const s = await shop();
  await s.bill(1, { digital: 100000, phone: "9876500001" });
  const seen = await viewFor(memoryStore(s.data), s.who.deputy);
  assert.equal(unverified(seen).length, 1);
  assert(!JSON.stringify(seen).includes("9876500001"));
});

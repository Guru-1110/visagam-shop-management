// Credit without the owner's approval: the shop's normal way of working.
import test from "node:test";
import assert from "node:assert/strict";
import { memoryStore, viewFor } from "../functions/ledger.js";
import { billMoney, creditGivenOn } from "../src/bills.js";
import { dayOf, shop } from "./support/ledger-shop.mjs";
const week = "2026-12-14";
const typed = (more) => ({ customer: "Regular", quantity: 60, rate: 1000, payLater: true, ...more });

test("the owner is not asked before giving credit until the owner turns it on", async () => {
  const s = await shop();
  assert.equal(s.data.settings.shop.askOwner, false);
  const p = { scope: "Pilot", stage: "2", askOwner: true };
  for (const role of ["cashier", "deputy", "driver"])
    await assert.rejects(s.run("policy", p, s.who[role]), /role/);
  await s.run("policy", p);
  // An older app does not know this setting, so it cannot turn it off by mistake.
  await s.run("policy", { scope: "Pilot", stage: "2" }, s.who.owner, { event: { format: 2 } });
  assert.equal(s.data.settings.shop.askOwner, true);
  assert.equal((await s.bill(1, { payLater: true, phone: "9876500001" })).status, "waiting");
  await s.run("policy", { ...p, askOwner: false });
  assert.equal((await s.bill(1, { customer: "Next", payLater: true, phone: "9876500002" })).status, "posted");
});
test("a cashier bills new, old, overdue and over-limit customers on credit, with a number at once", async () => {
  const s = await shop();
  await s.run("vehicle", { vehicle: "JCB 1", kind: "JCB", ownership: "Owned" });
  await s.run("material", { material: "Cement", unit: "bag", rate: 40000 });
  const item = (load, material, unit, rate) => ({ load, material, unit, quantity: 9000, rate });
  const jcb = (p, event) =>
    s.run("jcb", {
      vehicle: "JCB 1", customer: "Regular", site: "Site", dueDate: week, minutes: 600, breaks: 0,
      travelMinutes: 0, distance: 0, rate: 90000, method: "Free", load: "J" + p.n, payLater: true,
    }, s.who.cashier, { event }).then((r) => ({ ...r, load: "J" + p.n }));
  const made = [
    await s.bill(50, { payLater: true, phone: "9876500001" }),
    await s.bill(60, { customer: "Regular", payLater: true, dueDate: dayOf(1) }),
  ];
  s.goTo(3);
  made.push(
    await s.bill(70, { customer: "Regular", payLater: true }),
    await s.bill(80, { customer: "Regular", payLater: true, paid: 100000 }),
    await s.bill(1, {
      customer: "Regular", payLater: true, load: "M1", material: undefined, unit: undefined, quantity: undefined, rate: undefined,
      items: [item("M1", "Sand", "unit", 100000), item("M2", "Cement", "bag", 40000)],
    }),
    await jcb({ n: 1 }, { format: 4 }),
    // Made with no signal, and by an app from before this setting.
    await s.bill(90, { customer: "Regular", payLater: true }, s.who.cashier, { event: { offline: true } }),
    await s.bill(1, { customer: "Regular" }, s.who.cashier, { event: { format: 1, offline: true } }),
    await jcb({ n: 2 }, { format: 3 }),
  );
  for (const [i, b] of made.entries()) {
    assert.equal(b.status, "posted", "bill " + i);
    assert.match(s.data.loads[b.load].bill, /^VB-\d{6}$/);
    assert.equal(s.data.loads[b.load].approval, undefined);
  }
  assert.equal(new Set(made.map((b) => s.data.loads[b.load].bill)).size, made.length);
  assert.deepEqual(s.data.approvals, {});
  assert.equal(s.data.customers.Regular.limit, 500000, "the limit does not change");
  // The goods can go: the money is not in question, only later.
  assert.equal((await s.send(made[0].load)).status, "posted");
});
test("credit reserved for a phone is used while it lasts, and never blocks a bill", async () => {
  const s = await shop();
  const r = await s.run("reserveCredit", { customer: "Regular", forDevice: "cashier-phone", amount: 300000 });
  const p = { customer: "Regular", reserve: r.id };
  for (const [units, left] of [[2, 100000], [2, 100000], [1, 0]]) {
    const b = await s.bill(units, p, s.who.cashier, { event: { offline: true } });
    assert.deepEqual([b.status, s.data.reservations[r.id].remaining], ["posted", left]);
  }
});
test("Pay later still needs a phone number and a due date", async () => {
  const s = await shop();
  await assert.rejects(s.bill(2, { payLater: true }), /phone/i);
  await assert.rejects(s.bill(2, { payLater: true, phone: "9876500001", dueDate: "" }), /date/i);
  await assert.rejects(s.bill(2, { phone: "9876500001" }), /Pay later/);
  // Made with no signal, it is kept for the owner instead of being lost.
  const kept = await s.bill(2, { payLater: true }, s.who.cashier, { event: { offline: true } });
  assert.equal(kept.status, "review");
  assert.equal((await s.bill(2, { payLater: true, phone: "9876500001" })).status, "posted");
});
test("the form warns about the limit and overdue bills, and asks nobody", async () => {
  const s = await shop();
  await s.bill(9, { customer: "Regular", payLater: true, dueDate: "2099-01-01" });
  const money = async () => billMoney(typed(), await viewFor(memoryStore(s.data), s.who.cashier));
  assert.deepEqual([(await money()).warn, (await money()).needsOwner], [true, false]);
  await s.run("policy", { scope: "Pilot", stage: "2", askOwner: true });
  assert.deepEqual([(await money()).warn, (await money()).needsOwner], [true, true]);
  await s.run("customer", { customer: "Regular", limit: 900000000 });
  assert.deepEqual([(await money()).warn, (await money()).needsOwner], [false, false]);
});
test("credit given today: customer, amount, due date and who made the bill", async () => {
  const s = await shop();
  await s.bill(5, { customer: "Yesterday", payLater: true, phone: "9876500009" });
  s.goTo(2);
  const a = await s.bill(5, { payLater: true, phone: "9876500001", paid: 200000 });
  await s.bill(3, { paid: 300000 });
  const b = await s.bill(4, { customer: "Regular", payLater: true, dueDate: "2026-12-20" }, s.who.owner);
  const wrong = await s.bill(8, { customer: "Regular", payLater: true });
  await s.run("cancelBill", { ref: wrong.load, reason: "Wrong" });
  const list = () => creditGivenOn(s.data, dayOf(2)).map((x) => [x.customer, x.amount, x.dueDate, x.by]);
  assert.deepEqual(list(), [["Regular", 400000, "2026-12-20", "owner"], ["New person", 300000, week, "cashier"]]);
  // Paying it back the same day does not change what was given.
  const balance = () => creditGivenOn(s.data, dayOf(2)).find((x) => x.id === a.load);
  await s.cash(120000, { customer: "New person", target: a.load });
  assert.deepEqual([balance().amount, balance().stillToPay], [300000, 180000]);
  await s.cash(180000, { customer: "New person", target: a.load });
  assert.deepEqual([balance().amount, balance().stillToPay], [300000, 0]);
  assert.equal(list().length, 2);
  assert.equal(creditGivenOn(s.data, dayOf(2))[0].bill, s.data.loads[b.load].bill);
  // A bill the owner approved shows the person who made it.
  await s.run("policy", { scope: "Pilot", stage: "2", askOwner: true });
  const w = await s.bill(2, { customer: "Asked", payLater: true, phone: "9876500003" });
  assert.equal(list().length, 2, "a waiting bill is not credit yet");
  await s.run("approveBill", { ref: w.id });
  assert.deepEqual(list()[0], ["Asked", 200000, week, "cashier"]);
});
test("who can cancel bills and change rates stays the same", async () => {
  const s = await shop();
  const b = await s.bill(5, { payLater: true, phone: "9876500001" });
  for (const role of ["cashier", "deputy", "driver"]) {
    await assert.rejects(s.run("cancelBill", { ref: b.load, reason: "x" }, s.who[role]), /role/);
    await assert.rejects(s.run("material", { material: "Sand", unit: "unit", rate: 1 }, s.who[role]), /role/);
  }
  await assert.rejects(s.bill(5, { payLater: true, rate: 1 }), /owner-approved/);
  assert.equal((await s.run("cancelBill", { ref: b.load, reason: "x" })).status, "posted");
});

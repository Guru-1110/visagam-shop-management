import test from "node:test";
import assert from "node:assert/strict";
import * as ledger from "../functions/ledger.js";
import { say } from "../src/messages.js";
import { billStatus, billsOf } from "../src/bills.js";
const { collectedOn, emptyData, memoryStore, post, salesOn, viewFor } = ledger;

const start = Date.parse("2026-12-07T05:30:00Z"),
  dayOf = (n) => "2026-12-" + String(6 + n).padStart(2, "0"),
  week = "2026-12-14";
// A shop with an owner, a deputy, a cashier and a driver. Day 1 is 7 December.
async function shop() {
  let data = emptyData(),
    seq = 0,
    today = 1;
  const who = {};
  for (const role of ["owner", "deputy", "cashier", "driver"]) {
    who[role] = { uid: role, role, device: role + "-phone", shop: "visagam" };
    data.members[role] = { id: role, role, active: true, name: role };
    data.devices[role + "-phone"] = { id: role + "-phone", uid: role, active: true };
  }
  const run = async (type, p = {}, actor = who.owner, opts = {}) => {
    const copy = structuredClone(data),
      event = {
        id: "e" + ++seq, format: 3, type, p, uid: actor.uid, device: actor.device,
        shop: actor.shop, day: dayOf(opts.day ?? today), ...opts.event,
      };
    const result = await post(memoryStore(copy), event, actor, start + (today - 1) * 86400000 + seq * 1000);
    data = copy;
    return { ...result, id: event.id };
  };
  const old = (type, p, actor, event) => run(type, p, actor, { event: { format: 1, offline: true, ...event } });
  await run("policy", { scope: "Pilot", stage: "2" });
  await run("material", { material: "Sand", unit: "unit", rate: 100000 });
  await run("adjust", { material: "Sand", quantity: 900000, reason: "Count" });
  await run("vehicle", { vehicle: "Tractor", kind: "Tractor", ownership: "Owned" });
  for (const role of ["owner", "cashier", "driver"])
    await run("book", { book: role[0].toUpperCase(), collector: role, start: 1, end: 200 });
  await run("customer", { customer: "Regular", limit: 500000, phone: "9000000000" });
  const slips = { O: 0, C: 0, D: 0 };
  // Money is in paise: a unit of sand is ₹1,000 (100000).
  const bill = (units, p = {}, actor = who.cashier, opts) => {
    const book = actor.role[0].toUpperCase(),
      load = p.load || "L" + (seq + 1);
    return run(
      "sale",
      {
        customer: "New person", newCustomer: true, site: "Site", material: "Sand", unit: "unit",
        quantity: units * 1000, rate: 100000, dueDate: week, load, book,
        ...(p.paid && { serial: ++slips[book] }),
        ...(p.digital && { digitalSerial: ++slips[book], digitalMode: "UPI", bankRef: "UPI-" + seq }),
        ...p,
      },
      actor,
      opts,
    ).then((r) => ({ ...r, load }));
  };
  const cash = (amount, p = {}, actor = who.cashier, opts) => {
    const book = actor.role[0].toUpperCase();
    return run("receipt", { customer: "Regular", mode: "Cash", amount, book, serial: ++slips[book], ...p }, actor, opts);
  };
  const send = (load, opts, actor = who.cashier) =>
    run("trip", { ref: "S" + seq, route: "Godown → customer", vehicle: "Tractor", driver: "driver", material: "Sand", quantity: 1000, load }, actor, opts);
  return {
    who, run, old, bill, cash, send,
    get data() { return data; },
    get drawer() { return data.funds.drawer?.balance || 0; },
    due: (load) => data.loads[load].due,
    receipt: (id) => data.receipts[id],
    goTo: (n) => (today = n),
  };
}

// Days that were not closed.
test("sales continue when two or three days were not closed, and each day's cash is right", async () => {
  const s = await shop();
  await s.run("opening", { kind: "Drawer", ref: "O1", amount: 100000, ownerSign: "x", accountant: "y" });
  await s.cash(50000);
  s.goTo(2);
  await s.cash(70000);
  await s.run("payout", { kind: "Expense", subject: "Tea", amount: 20000 });
  assert.equal((await s.bill(1, { paid: 100000 })).status, "posted");
  s.goTo(3);
  await s.cash(30000);
  assert.equal((await s.bill(1, { paid: 100000 })).status, "posted");
  // ₹100 went missing. The owner counts the whole drawer on day 3 and closes the days in order.
  const inDrawer = 430000 - 10000;
  assert.equal(s.drawer, 430000);
  const close = async (day, counted) => {
    await s.run("count", { amount: counted }, s.who.owner, { day });
    // A sale between the count and the close must not change the older day.
    if (day < 3) await s.cash(5000);
    await s.run("close", { reason: "Late close" }, s.who.owner, { day });
    const d = s.data.days[dayOf(day)];
    return [d.expected, d.counted, d.variance];
  };
  await assert.rejects(
    (async () => {
      await s.run("count", { amount: inDrawer }, s.who.owner, { day: 2 });
      await s.run("close", { reason: "Wrong order" }, s.who.owner, { day: 2 });
    })(),
    /earlier day/,
  );
  assert.deepEqual(await close(1, inDrawer), [150000, 140000, -10000]);
  assert.deepEqual(await close(2, inDrawer + 5000), [290000, 290000, 0]);
  assert.deepEqual(await close(3, inDrawer + 10000), [430000, 430000, 0]);
  assert.equal(s.drawer, inDrawer + 10000);
  assert.deepEqual([1, 2, 3].map((n) => collectedOn(s.data, dayOf(n))), [50000, 170000, 140000]);
});
test("yesterday's entries from a phone still post to yesterday while it is not closed", async () => {
  const s = await shop();
  await s.run("assignCollector", { customer: "Regular", collector: "driver" });
  await s.cash(50000);
  s.goTo(2);
  await s.cash(70000);
  const late = await s.cash(20000, {}, s.who.driver, { day: 1, event: { offline: true } });
  assert.equal(late.status, "posted");
  assert.equal(collectedOn(s.data, dayOf(1)), 70000);
  assert.equal(s.data.funds.driver.balance, 20000);
  await s.run("count", { amount: 120000 }, s.who.owner, { day: 1 });
  await s.run("close", { reason: "x" }, s.who.owner, { day: 1 });
  assert.equal(s.data.days[dayOf(1)].variance, 0);
  assert.equal((await s.cash(1000, {}, s.who.driver, { day: 1, event: { offline: true } })).status, "review");
  assert.equal((await s.cash(1000)).status, "posted", "a late entry does not move the shop back to yesterday");
});
test("a phone entry from a day nobody else worked still posts when the shop has not moved on", async () => {
  const s = await shop();
  await s.cash(50000);
  await s.run("count", { amount: 50000 });
  await s.run("close", { reason: "x" });
  s.goTo(3);
  const sunday = await s.cash(1000, {}, s.who.cashier, { day: 2, event: { offline: true } });
  assert.equal(sunday.status, "posted");
  assert.equal(s.data.settings.activeDay.day, dayOf(2));
  assert.equal((await s.cash(1000)).status, "posted");
});
test("a phone that finished today has also finished the days before", async () => {
  const s = await shop();
  await s.cash(50000);
  s.goTo(2);
  await s.cash(70000);
  await s.run("count", { amount: 120000 }, s.who.owner, { day: 1 });
  for (const actor of Object.values(s.who)) await s.run("submitDevice", {}, actor);
  await s.run("close", {}, s.who.owner, { day: 1 });
  assert.deepEqual(s.data.days[dayOf(1)].missingDevices, []);
});
test("a difference found at a late close is used once when a wrong receipt is reversed", async () => {
  const s = await shop();
  await s.cash(50000);
  s.goTo(2);
  // ₹5,000 typed for ₹500 today. Closing yesterday finds the shortage first.
  const wrong = await s.cash(500000);
  const count = { amount: 100000 };
  await s.run("count", count, s.who.owner, { day: 1 });
  await s.run("close", { reason: "Short" }, s.who.owner, { day: 1 });
  const undo = (id) => s.run("reverseReceipt", { ref: id, reason: "Extra zero", closedShort: 450000 });
  await undo(wrong.id);
  assert.equal(s.drawer, 50000);
  // A second receipt cannot use the same shortage, whichever day it is from.
  const other = await s.cash(500000);
  await assert.rejects(undo(other.id), /day close/);
});
test("a late close is not used for a receipt written after the drawer was counted", async () => {
  const s = await shop();
  await s.cash(500000);
  s.goTo(2);
  await s.run("count", { amount: 50000 }, s.who.owner, { day: 1 });
  const after = await s.cash(500000);
  await s.run("close", { reason: "Short" }, s.who.owner, { day: 1 });
  await assert.rejects(
    s.run("reverseReceipt", { ref: after.id, reason: "Wrong", closedShort: 450000 }),
    /day close/,
  );
});
test("a shortage used by an older receipt cannot be used again by a newer one", async () => {
  const s = await shop();
  const a = await s.cash(100000);
  await s.run("count", { amount: 100000 });
  await s.run("close", { reason: "x" });
  s.goTo(2);
  const b = await s.cash(100000);
  await s.run("count", { amount: 100000 });
  await s.run("close", { reason: "Short by one" });
  s.goTo(3);
  const undo = (r) => s.run("reverseReceipt", { ref: r.id, reason: "Twice", closedShort: 100000 });
  await undo(a);
  await assert.rejects(undo(b), /day close/);
});
test("a cashier cannot work out the expected cash before the day is closed", async () => {
  const s = await shop();
  await s.cash(50000);
  s.goTo(2);
  await s.cash(70000);
  await s.run("count", { amount: 111000 }, s.who.cashier, { day: 1 });
  const seen = await viewFor(memoryStore(s.data), s.who.cashier),
    d = seen.days[dayOf(1)];
  assert.equal(d.counted, 111000, "they see what they typed");
  assert(!JSON.stringify(seen.days).includes("70000") && !JSON.stringify(d).includes("41000"));
});

// Payment on the bill.
test("cash and UPI together on one bill: only the cash is in the drawer until UPI is verified", async () => {
  const s = await shop();
  const b = await s.bill(10, { paid: 400000, digital: 600000 });
  assert.equal(b.status, "posted");
  assert.deepEqual([s.drawer, s.due(b.load), collectedOn(s.data, dayOf(1))], [400000, 600000, 400000]);
  const [first, second] = Object.values(s.data.receipts);
  assert.deepEqual([first.mode, first.verified, second.mode, second.verified], ["Cash", true, "UPI", false]);
  assert.notEqual(first.serial, second.serial);
  await s.run("verify", { ref: second.id, bankRef: "UTR1" }, s.who.deputy);
  assert.deepEqual([s.due(b.load), s.drawer, collectedOn(s.data, dayOf(1))], [0, 400000, 1000000]);
});
test("a bill paid in full by UPI or Bank saves without approval or a phone number", async () => {
  const s = await shop();
  const b = await s.bill(5, { digital: 500000 });
  assert.equal(b.status, "posted");
  assert(s.data.loads[b.load].bill);
  assert.equal(s.due(b.load), 500000);
  await assert.rejects(s.bill(1, { digital: 100000, bankRef: " " }), /reference/);
  await assert.rejects(s.bill(1, { paid: 60000, digital: 60000 }), /exceeds/);
  const used = Object.values(s.data.receipts)[0].bankRef;
  await assert.rejects(s.bill(1, { digital: 100000, bankRef: used }), /already used/);
  const offline = await s.bill(1, { digital: 100000, bankRef: used }, s.who.cashier, { event: { offline: true } });
  assert.equal(offline.status, "review", "a repeated reference from a phone is kept for the owner");
  assert.equal(s.data.loads[offline.load], undefined);
});
test("a bill from an older app still posts its payment as cash", async () => {
  const s = await shop();
  const p = { customer: "Regular", site: "Site", material: "Sand", unit: "unit", quantity: 1000, rate: 100000, dueDate: week };
  const r = await s.old("sale", { ...p, load: "OLD", paid: 100000, book: "C", serial: 150 }, s.who.cashier);
  assert.equal(r.status, "posted");
  assert.deepEqual([s.drawer, s.due("OLD")], [100000, 0]);
});

// Dispatch while bank money is not verified.
test("unverified money above the customer's limit stops dispatch until it is verified", async () => {
  const s = await shop();
  const b = await s.bill(5, { digital: 500000 });
  await assert.rejects(s.send(b.load), /not verified/);
  const offline = await s.send(b.load, { event: { offline: true } });
  assert.equal(offline.status, "review");
  assert.equal(s.data.loads[b.load].dispatched, undefined);
  await s.run("verify", { ref: Object.keys(s.data.receipts)[0], bankRef: "UTR1" }, s.who.deputy);
  assert.equal((await s.send(b.load)).status, "posted");
});
test("unverified money within the customer's available limit allows dispatch", async () => {
  const s = await shop();
  const b = await s.bill(5, { customer: "Regular", digital: 500000 });
  assert.equal(ledger.deliveryState(s.data.loads[b.load], {
    customer: s.data.customers.Regular, loads: Object.values(s.data.loads),
    receipt: Object.values(s.data.receipts)[0], reservations: [],
  }, dayOf(1)), "warn");
  assert.equal((await s.send(b.load)).status, "posted");
  // The limit is now used up by money that is still unverified.
  const next = await s.bill(1, { customer: "Regular", digital: 100000 });
  await assert.rejects(s.send(next.load), /not verified/);
});
test("the owner can approve unverified money as credit; a cashier or deputy cannot", async () => {
  const s = await shop();
  const b = await s.bill(5, { digital: 500000 });
  for (const actor of [s.who.cashier, s.who.deputy])
    await assert.rejects(s.run("allowDelivery", { ref: b.load, dueDate: week }, actor), /role/);
  await assert.rejects(s.run("allowDelivery", { ref: b.load, dueDate: week }), /phone/i, "this is credit too");
  const ok = await s.run("allowDelivery", { ref: b.load, dueDate: week, phone: "9876500001" });
  assert.equal(s.data.customers["New person"].phone, "9876500001");
  const { by, amount, dueDate, event } = s.data.loads[b.load].release;
  assert.deepEqual([by, amount, dueDate, event], ["owner", 500000, week, ok.id]);
  assert.equal(s.data.customers["New person"].limit, 0);
  assert.equal((await s.send(b.load)).status, "posted");
});
test("when the bank money never came, the bill is unpaid and dispatch stays blocked", async () => {
  const s = await shop();
  const b = await s.bill(5, { digital: 500000 });
  await s.run("reverseReceipt", { ref: Object.keys(s.data.receipts)[0], reason: "Not received" });
  assert.equal(s.due(b.load), 500000);
  await assert.rejects(s.send(b.load), /not verified/);
  await s.cash(500000, { customer: "New person" });
  assert.equal((await s.send(b.load)).status, "posted");
  // Verified first, then found to be wrong.
  const c = await s.bill(2, { customer: "Other", digital: 200000 });
  await s.run("verify", { ref: c.id + "-bank", bankRef: "U2" });
  await s.run("reverseReceipt", { ref: c.id + "-bank", reason: "Bank took it back" });
  await assert.rejects(s.send(c.load), /not verified/);
});

// Shop settings and credit.
test("only the owner sets the new-customer limit and days to pay; older apps do not clear them", async () => {
  const s = await shop();
  const p = { scope: "Pilot", stage: "2", newLimit: 200000, payDays: 10 };
  await assert.rejects(s.run("policy", p, s.who.cashier), /role/);
  await s.run("policy", p);
  await s.run("policy", { scope: "Pilot", stage: "2" }, s.who.owner, { event: { format: 2 } });
  assert.deepEqual([s.data.settings.shop.newLimit, s.data.settings.shop.payDays], [200000, 10]);
  await assert.rejects(s.run("policy", { ...p, payDays: -1 }), /number|days/i);
  const b = await s.bill(2, { payLater: true, phone: "9876500001" });
  assert.equal(b.status, "posted");
  await s.run("policy", { ...p, newLimit: 900000 });
  assert.equal(s.data.customers["New person"].limit, 200000, "existing customers keep their limit");
});
test("credit needs a phone number, full payment does not, and a saved number is kept", async () => {
  const s = await shop();
  await assert.rejects(s.bill(2, { payLater: true }), /phone/i);
  await assert.rejects(s.bill(2, { payLater: true, phone: "12" }), /phone/i);
  const paid = await s.bill(1, { paid: 100000 });
  assert.equal(paid.status, "posted");
  // They paid in full before, so no number was saved. Credit now needs one.
  await assert.rejects(s.bill(2, { newCustomer: false, payLater: true }), /phone/i);
  await s.bill(2, { newCustomer: false, payLater: true, phone: "98765 00001" });
  assert.equal(s.data.customers["New person"].phone, "9876500001");
  await s.bill(1, { customer: "Regular", payLater: true, phone: "9111111111" });
  assert.equal(s.data.customers.Regular.phone, "9000000000");
  // Changing the limit without typing the number again must not lose it.
  await s.run("customer", { customer: "Regular", limit: 500000 });
  assert.equal(s.data.customers.Regular.phone, "9000000000");
  const seen = await viewFor(memoryStore(s.data), s.who.cashier);
  assert.deepEqual([seen.customers.Regular.hasPhone, seen.customers.Regular.phone], [true, undefined]);
  assert(!JSON.stringify(seen).includes("9876500001"), "a cashier does not see saved numbers");
});
test("the owner approves one bill on the form without raising the limit", async () => {
  const s = await shop();
  await assert.rejects(s.bill(3, { phone: "9876500001" }, s.who.owner), /Pay later/);
  const b = await s.bill(8, { paid: 300000, payLater: true, approve: true, phone: "9876500001" }, s.who.owner);
  assert.equal(b.status, "posted");
  const { approval, granted, due } = s.data.loads[b.load];
  assert.deepEqual([approval.by, approval.amount, approval.dueDate, granted, due], ["owner", 500000, week, 500000, 500000]);
  assert(approval.at > start);
  assert.equal(s.data.customers["New person"].limit, 0);
  assert.equal((await s.send(b.load)).status, "posted", "approved credit does not block dispatch");
  // Ticking the box as a cashier gives nothing.
  const c = await s.bill(1, { customer: "Other", payLater: true, approve: true, phone: "9876500002" });
  assert.equal(c.status, "waiting");
});
test("credit within the limit saves, unless the customer is overdue or has an unpaid approved bill", async () => {
  const s = await shop();
  const regular = (units, p, actor) => s.bill(units, { customer: "Regular", payLater: true, ...p }, actor);
  const first = await regular(2, { dueDate: dayOf(2) });
  assert.equal(first.status, "posted");
  assert.equal(s.data.loads[first.load].approval, undefined);
  s.goTo(3);
  assert.equal((await regular(1)).status, "waiting", "overdue");
  await s.cash(200000);
  const big = await regular(9, { approve: true }, s.who.owner);
  assert.equal(big.status, "posted");
  await s.cash(700000);
  // ₹2,000 of the approved bill is left, well within the ₹5,000 limit.
  assert.equal((await regular(1)).status, "waiting", "unpaid approved bill");
  await assert.rejects(
    s.run("reserveCredit", { customer: "Regular", forDevice: "cashier-phone", amount: 100000 }),
    /explain/i,
  );
  // JCB work on credit follows the same rule.
  await s.run("vehicle", { vehicle: "JCB 1", kind: "JCB", ownership: "Owned" });
  const jcb = () =>
    s.run("jcb", {
      vehicle: "JCB 1", customer: "Regular", site: "Site", dueDate: week, minutes: 60,
      breaks: 0, travelMinutes: 0, distance: 0, rate: 90000, method: "Free",
    });
  await assert.rejects(jcb(), /owner approval|credit/i);
  await s.cash(200000);
  assert.equal((await regular(1)).status, "posted", "approved bill is paid");
  assert.equal((await jcb()).status, "posted");
});

// Waiting for the owner.
test("a waiting bill has no number, is not a sale and cannot be dispatched, but its cash counts", async () => {
  const s = await shop();
  const b = await s.bill(10, { paid: 400000, payLater: true, phone: "9876500001" });
  assert.equal(b.status, "waiting");
  assert.equal(s.data.loads[b.load], undefined);
  assert.equal(s.data.settings.billSequence, undefined);
  assert.deepEqual([salesOn(s.data, dayOf(1)), collectedOn(s.data, dayOf(1)), s.drawer], [0, 400000, 400000]);
  await assert.rejects(s.send(b.load), /Unknown|not found/i);
  const w = s.data.approvals[b.id];
  assert.deepEqual([w.status, w.total, w.unpaid, w.dueDate, w.uid], ["waiting", 1000000, 600000, week, "cashier"]);
  // The money belongs to this bill, so nothing else may take it.
  const receipt = Object.keys(s.data.receipts)[0];
  const other = await s.bill(1, { newCustomer: false, paid: 50000, payLater: true });
  assert.equal(other.status, "waiting");
  assert.equal(s.receipt(receipt).available, 400000);
  await assert.rejects(s.run("refund", { ref: receipt, amount: 1000, reason: "x" }), /waiting bill/);
  await assert.rejects(s.run("reverseReceipt", { ref: receipt, reason: "x" }), /waiting bill/);
  await assert.rejects(s.bill(1, { load: b.load, paid: 100000 }), /already/);
});
test("approving makes the bill on that day, uses the money taken and records the decision", async () => {
  const s = await shop();
  const b = await s.bill(10, { paid: 400000, payLater: true, phone: "9876500001" });
  for (const actor of [s.who.cashier, s.who.deputy, s.who.driver])
    await assert.rejects(s.run("approveBill", { ref: b.id }, actor), /role/);
  s.goTo(2);
  const yes = await s.run("approveBill", { ref: b.id, dueDate: "2026-12-20" });
  const l = s.data.loads[b.load];
  assert(l.bill);
  assert.deepEqual([l.total, l.due, l.day, l.dueDate], [1000000, 600000, dayOf(2), "2026-12-20"]);
  assert.deepEqual([salesOn(s.data, dayOf(1)), salesOn(s.data, dayOf(2)), s.drawer], [0, 1000000, 400000]);
  const w = s.data.approvals[b.id];
  assert.deepEqual([w.status, w.decidedBy, w.amount, w.dueDate, w.decision, w.bill],
    ["approved", "owner", 600000, "2026-12-20", yes.id, l.bill]);
  assert(w.decidedAt > start);
  assert.equal(s.data.customers["New person"].limit, 0);
  await assert.rejects(s.run("approveBill", { ref: b.id }), /already decided/);
  await assert.rejects(s.run("refuseBill", { ref: b.id }), /already decided/);
  assert.equal((await s.send(b.load)).status, "posted");
});
test("the owner approves the amount they saw, not a different one", async () => {
  const s = await shop();
  await s.cash(300000);
  const b = await s.bill(9, { customer: "Regular", payLater: true });
  const w = () => ledger.waitingAmount(s.data.approvals[b.id], Object.values(s.data.receipts));
  assert.deepEqual([b.status, w()], ["waiting", 600000]);
  // The customer takes back their advance before the owner decides.
  await s.run("refund", { ref: Object.keys(s.data.receipts)[0], amount: 300000, reason: "Asked" });
  assert.equal(w(), 900000);
  await assert.rejects(s.run("approveBill", { ref: b.id, amount: 600000 }), /changed/);
  await s.run("approveBill", { ref: b.id, amount: 900000 });
  assert.equal(s.data.loads[b.load].approval.amount, 900000);
});
test("money from a refused bill is kept apart until the owner refunds it or uses it for dues", async () => {
  const s = await shop();
  await s.bill(2, { customer: "Regular", payLater: true });
  const [older] = Object.keys(s.data.loads);
  const b = await s.bill(9, { customer: "Regular", paid: 300000, payLater: true });
  assert.equal(b.status, "waiting");
  await s.run("refuseBill", { ref: b.id, reason: "Too much" });
  const w = s.data.approvals[b.id];
  assert.deepEqual([w.status, w.decidedBy, w.amount, w.dueDate], ["refused", "owner", 600000, week]);
  const receipt = Object.keys(s.data.receipts)[0];
  assert.deepEqual([s.due(older), s.receipt(receipt).available, s.drawer], [200000, 300000, 300000]);
  // Other entries for this customer must not use it either.
  await s.cash(50000);
  assert.deepEqual([s.due(older), s.receipt(receipt).available], [150000, 300000]);
  await s.run("refund", { ref: receipt, amount: 100000, reason: "Customer asked" });
  assert.equal(s.drawer, 250000);
  await assert.rejects(s.run("useAdvance", { ref: receipt }, s.who.cashier), /role/);
  await s.run("useAdvance", { ref: receipt });
  assert.deepEqual([s.due(older), s.receipt(receipt).available], [0, 50000]);
});
test("a waiting bill with unverified UPI money: approval covers only the unpaid part", async () => {
  const s = await shop();
  const b = await s.bill(10, { digital: 400000, payLater: true, phone: "9876500001" });
  assert.equal(s.data.approvals[b.id].unpaid, 600000);
  await s.run("approveBill", { ref: b.id });
  assert.equal(s.data.loads[b.load].approval.amount, 600000);
  assert.equal(s.due(b.load), 1000000);
  await assert.rejects(s.send(b.load), /not verified/);
  await s.run("verify", { ref: Object.keys(s.data.receipts)[0], bankRef: "U" });
  assert.equal(s.due(b.load), 600000);
  assert.equal((await s.send(b.load)).status, "posted");
});

// Several items on one bill.
const three = (n, more = {}) => ({
  material: undefined, unit: undefined, quantity: undefined, rate: undefined, load: undefined,
  items: [
    { load: n + "-1", material: "Sand", unit: "unit", quantity: 2000, rate: 100000 },
    { load: n + "-2", material: "Cement", unit: "bag", quantity: 5000, rate: 40000 },
    { load: n + "-3", material: "Bricks", unit: "piece", quantity: 250000, rate: 850 },
  ],
  ...more,
});
// Sand ₹2,000 + cement ₹2,000 + bricks ₹2,125.
const threeTotal = 612500;
async function yard() {
  const s = await shop();
  await s.run("material", { material: "Cement", unit: "bag", rate: 40000 });
  await s.run("material", { material: "Bricks", unit: "piece", rate: 850 });
  await s.run("adjust", { material: "Cement", quantity: 900000, reason: "Count" });
  await s.run("adjust", { material: "Bricks", quantity: 9000000, reason: "Count" });
  const lines = (n) => [1, 2, 3].map((i) => s.data.loads[n + "-" + i]);
  return Object.assign(s, {
    lines,
    three: (n, p, actor, opts) => s.bill(0, three(n, p), actor, opts),
    status: (n) => lines(n).map((l) => billStatus(s.data, l)),
    item: (load, material, opts) =>
      s.run("trip", { ref: "T" + load + (opts?.n || ""), route: "Godown → customer", vehicle: "Tractor", driver: "driver", material, quantity: 1000, load }, s.who.cashier),
  });
}
test("several items are one entry with one bill number, and delivery and tax count once", async () => {
  const s = await yard();
  const r = await s.three("A", { delivery: 50000, tax: 10000, paid: threeTotal + 60000 });
  assert.equal(r.status, "posted");
  const [a, b, c] = s.lines("A");
  assert.deepEqual([a, b, c].map((l) => l.bill), ["VB-000001", "VB-000001", "VB-000001"]);
  assert.deepEqual([a, b, c].map((l) => [l.material, l.quantity, l.unit, l.rate, l.amount]), [
    ["Sand", 2000, "unit", 100000, 200000],
    ["Cement", 5000, "bag", 40000, 200000],
    ["Bricks", 250000, "piece", 850, 212500],
  ]);
  assert.deepEqual([a, b, c].map((l) => [l.total, l.due, l.part]), [
    [threeTotal + 60000, 0, undefined], [0, 0, "A-1"], [0, 0, "A-1"],
  ]);
  assert.deepEqual([a.customer, b.site, c.dueDate], [b.customer, c.site, a.dueDate]);
  assert.deepEqual([salesOn(s.data, dayOf(1)), s.drawer], [threeTotal + 60000, threeTotal + 60000]);
  const [bill] = billsOf(s.data);
  assert.deepEqual([bill.id, bill.total, bill.lines.length], ["A-1", threeTotal + 60000, 3]);
  // The next bill gets the next number.
  assert.equal((await s.bill(1, { paid: 100000 })).status, "posted");
  assert.equal(billsOf(s.data).length, 2);
});
test("one wrong item saves nothing", async () => {
  const s = await yard();
  await s.bill(1, { paid: 100000, load: "used" });
  const change = (i, x) => {
    const p = three("B", { paid: threeTotal });
    p.items[i] = { ...p.items[i], ...x };
    return p;
  };
  const wrong = {
    "unknown material": change(2, { material: "Marble" }),
    "another unit": change(1, { unit: "unit" }),
    "a rate the owner did not set": change(2, { rate: 1 }),
    "no quantity": change(1, { quantity: 0 }),
    "a load used on another bill": change(2, { load: "used" }),
    "the same load twice": change(2, { load: "B-1" }),
    "no items": three("B", { items: [] }),
    "too many items": three("B", { items: Array.from({ length: 21 }, (_, i) => ({ ...three("B").items[0], load: "B" + i })) }),
    "paid too much": three("B", { paid: threeTotal + 1 }),
  };
  for (const [why, p] of Object.entries(wrong)) {
    const copy = structuredClone(s.data),
      { cashier } = s.who,
      { days, devices, ...before } = structuredClone(copy);
    await assert.rejects(
      post(
        memoryStore(copy),
        {
          id: "wrong", format: 4, type: "sale", uid: "cashier", device: cashier.device, shop: "visagam", day: dayOf(1),
          p: { customer: "Someone new", newCustomer: true, site: "Site", dueDate: week, book: "C", serial: 90, ...p },
        },
        cashier, start + 1e6,
      ),
      undefined, why,
    );
    const { days: _, devices: __, ...after } = copy;
    assert.deepEqual(after, before, why);
  }
});
test("a part payment lowers the whole bill and never marks the bill or an item as paid", async () => {
  const s = await yard();
  await s.run("customer", { customer: "Regular", limit: 5000000, phone: "9000000000" });
  await s.three("C", { customer: "Regular", payLater: true });
  const other = await s.bill(1, { customer: "Regular", payLater: true, dueDate: "2026-12-10" });
  assert.deepEqual(s.status("C"), ["Due", "Due", "Due"]);
  const left = () => billsOf(s.data).find((b) => b.id === "C-1").due;
  // Exactly the price of the first item, then of the second one, chosen by any item of the bill.
  await s.cash(200000, { target: "C-1" });
  assert.deepEqual([left(), ...s.status("C")], [threeTotal - 200000, "Partial", "Partial", "Partial"]);
  await s.cash(200000, { target: "C-2" });
  assert.deepEqual([left(), ...s.status("C")], [threeTotal - 400000, "Partial", "Partial", "Partial"]);
  // One paisa short is still not paid.
  await s.cash(212499, { target: "C-3" });
  assert.deepEqual([left(), ...s.status("C")], [1, "Partial", "Partial", "Partial"]);
  assert.equal(s.due(other.load), 100000, "money for this bill does not go to another bill");
  // The driver of the third item sees what is left on the whole bill.
  await s.item("C-3", "Bricks");
  const seen = await viewFor(memoryStore(s.data), s.who.driver);
  assert.deepEqual(billsOf(seen).map((b) => [b.bill, b.total, b.due]), [["VB-000001", threeTotal, 1]]);
  await s.cash(1, { target: "C-1" });
  assert.deepEqual([left(), ...s.status("C")], [0, "Paid", "Paid", "Paid"]);
  // A write-off on any item is on the whole bill too.
  await s.three("D", { customer: "Regular", payLater: true });
  await s.run("writeoff", { ref: "D-3", amount: 12500, reason: "Rounding" });
  assert.deepEqual([s.due("D-1"), ...s.status("D")], [600000, "Partial", "Partial", "Partial"]);
});
test("the credit limit and the owner's approval use the total of the whole bill", async () => {
  const s = await yard();
  // Each item is within the ₹5,000 limit, the bill is not.
  const w = await s.three("E", { customer: "Regular", payLater: true, paid: 100000 });
  assert.equal(w.status, "waiting");
  assert.deepEqual(s.lines("E"), [undefined, undefined, undefined]);
  assert.deepEqual([s.data.approvals[w.id].unpaid, s.data.approvals[w.id].details.items.length], [threeTotal - 100000, 3]);
  // Its loads are taken, so another bill cannot use them while it waits.
  await assert.rejects(s.bill(1, { load: "E-3", paid: 100000 }), /already billed/);
  await s.run("approveBill", { ref: w.id, amount: threeTotal - 100000 });
  assert.deepEqual(s.lines("E").map((l) => [l.bill, l.due]), [["VB-000001", threeTotal - 100000], ["VB-000001", 0], ["VB-000001", 0]]);
  assert.equal(s.data.loads["E-1"].approval.amount, threeTotal - 100000);
  // Paying enough of it brings the rest under the limit.
  await s.cash(threeTotal - 100000, { target: "E-1" });
  assert.equal((await s.three("F", { customer: "Regular", payLater: true, paid: 112500 })).status, "posted");
  const owner = await s.three("G", { payLater: true, approve: true, phone: "9876500001" }, s.who.owner);
  assert.equal(owner.status, "posted");
  const refused = await s.three("H", { customer: "Other", payLater: true, phone: "9876500002" });
  await s.run("refuseBill", { ref: refused.id });
  assert.deepEqual(s.lines("H"), [undefined, undefined, undefined]);
});
test("each item is dispatched separately, and unverified money holds every item", async () => {
  const s = await yard();
  const b = await s.three("J", { paid: 400000, digital: 212500 });
  for (const [load, material] of [["J-1", "Sand"], ["J-2", "Cement"], ["J-3", "Bricks"]])
    await assert.rejects(s.item(load, material), /not verified/i, load);
  await s.run("verify", { ref: b.id + "-bank", bankRef: "UTR-1" });
  await assert.rejects(s.item("J-2", "Sand"), /material differs/);
  await s.item("J-2", "Cement");
  assert.deepEqual(s.lines("J").map((l) => l.dispatched || 0), [0, 1000, 0]);
  await s.item("J-3", "Bricks");
  assert.deepEqual(s.lines("J").map((l) => l.dispatched || 0), [0, 1000, 1000]);
  // The owner can also allow the whole bill from any of its items.
  await s.three("K", { customer: "Second", digital: threeTotal });
  await s.run("allowDelivery", { ref: "K-2", dueDate: week, phone: "9876500003" });
  for (const [load, material] of [["K-1", "Sand"], ["K-3", "Bricks"]]) await s.item(load, material);
});
test("cancelling a bill cancels all its items, after sent stock is back", async () => {
  const s = await yard();
  await s.three("M", { paid: 300000, payLater: true, approve: true, phone: "9876500001", delivery: 5000 }, s.who.owner);
  await s.item("M-2", "Cement");
  await assert.rejects(s.run("cancelBill", { ref: "M-1", reason: "Wrong" }), /returned stock/);
  await s.run("returnStock", { material: "Cement", quantity: 1000, load: "M-2", reason: "Back" });
  await s.run("cancelBill", { ref: "M-3", reason: "Wrong" });
  assert.deepEqual(s.status("M"), ["Cancelled", "Cancelled", "Cancelled"]);
  assert.deepEqual([salesOn(s.data, dayOf(1)), s.due("M-1"), s.drawer], [0, 0, 300000]);
  const [money] = Object.values(s.data.receipts);
  assert.deepEqual([money.available, money.target], [300000, ""]);
  await assert.rejects(s.item("M-1", "Sand"), /cancelled/);
});
test("a one-item bill is saved exactly as before, from this app and from older ones", async () => {
  const s = await yard();
  const p = { customer: "Regular", site: "Site", material: "Sand", unit: "unit", quantity: 1000, rate: 100000, dueDate: week, payLater: true };
  const saved = [];
  for (const [i, format] of [undefined, 2, 3, 4].entries()) {
    await s.run("sale", { ...p, load: "S" + i, ...(!(format >= 3) && { payLater: undefined }) }, s.who.cashier, { event: { format } });
    const { id, bill, at, ...row } = s.data.loads["S" + i];
    saved.push(row);
  }
  for (const row of saved) assert.deepEqual(row, saved[0]);
  assert.deepEqual(Object.keys(saved[0]).filter((k) => ["items", "part", "amount", "slip"].includes(k)), []);
});

// The slip a customer gets when there is no signal.
test("a bill made with no signal keeps its slip code, also when the owner approves it later", async () => {
  const s = await yard();
  const offline = { event: { offline: true, created: start } };
  const a = await s.three("N", { paid: threeTotal }, s.who.cashier, offline);
  const code = ledger.slipCode(a.id);
  assert.deepEqual(s.lines("N").map((l) => l.slip), [code, code, code]);
  const w = await s.three("P", { payLater: true, phone: "9876500001" }, s.who.cashier, offline);
  assert.equal(w.status, "waiting");
  await s.run("approveBill", { ref: w.id });
  assert.equal(s.data.loads["P-1"].slip, ledger.slipCode(w.id));
  // A weak signal can print a slip too, because the bill reaches the shop late.
  const late = await s.bill(1, { paid: 100000 }, s.who.cashier, { event: { created: start } });
  assert.equal(s.data.loads[late.load].slip, ledger.slipCode(late.id));
  const quick = await s.bill(1, { paid: 100000 });
  assert.equal("slip" in s.data.loads[quick.load], false);
  assert.match(ledger.slipCode(crypto.randomUUID()), /^[0-9A-F]{6}$/);
});

// JCB work.
async function digger() {
  const s = await shop();
  await s.run("vehicle", { vehicle: "JCB 1", kind: "JCB", ownership: "Owned" });
  await s.run("customer", { customer: "No phone", limit: 0 });
  let n = 0;
  // Two hours at ₹900 and ₹100 travel: ₹1,900.
  const jcb = (p = {}, actor = s.who.cashier, opts) => {
    const load = p.load || "W" + ++n;
    return s.run("jcb", {
      vehicle: "JCB 1", customer: "Regular", site: "Site", dueDate: week, minutes: 130, breaks: 10,
      travelMinutes: 0, distance: 0, rate: 90000, method: "Flat", travelRate: 10000, book: actor.role[0].toUpperCase(), load, ...p,
    }, actor, { ...opts, event: { format: 4, ...opts?.event } }).then((r) => ({ ...r, load }));
  };
  return Object.assign(s, { jcb });
}
test("JCB work above the limit waits for the owner, and becomes a bill when approved", async () => {
  const s = await digger();
  await s.run("customer", { customer: "Regular", limit: 100000, phone: "9000000000" });
  await assert.rejects(s.jcb(), /Pay later/);
  const w = await s.jcb({ payLater: true, paid: 40000, serial: 1 });
  assert.equal(w.status, "waiting");
  assert.deepEqual([Object.keys(s.data.jobs).length, Object.keys(s.data.loads).length, s.drawer], [0, 0, 40000]);
  s.goTo(2);
  await s.run("approveBill", { ref: w.id, amount: 150000 });
  const l = s.data.loads[w.load],
    [job] = Object.values(s.data.jobs);
  assert.deepEqual([l.bill, l.total, l.due, l.working, l.travelFee, l.day], ["VB-000001", 190000, 150000, 120, 10000, dayOf(2)]);
  assert.deepEqual([job.bill, job.amount, job.vehicle, job.day], [l.bill, 190000, "JCB 1", dayOf(1)]);
  const refused = await s.jcb({ payLater: true });
  await s.run("refuseBill", { ref: refused.id });
  assert.equal(Object.keys(s.data.jobs).length, 1);
  await s.run("cancelBill", { ref: w.load, reason: "Wrong" });
  assert.ok(Object.values(s.data.jobs)[0].cancelled);
});
test("JCB work can be paid by cash and UPI, and needs a phone number for credit", async () => {
  const s = await digger();
  const b = await s.jcb({ paid: 100000, serial: 1, digital: 90000, digitalSerial: 2, digitalMode: "UPI", bankRef: "J1", customer: "No phone" });
  assert.equal(b.status, "posted");
  assert.deepEqual([s.due(b.load), s.drawer, billStatus(s.data, s.data.loads[b.load])], [90000, 100000, "Partial"]);
  await s.run("verify", { ref: b.id + "-bank", bankRef: "J1" });
  assert.equal(s.due(b.load), 0);
  await assert.rejects(s.jcb({ customer: "No phone", payLater: true }), /phone number/);
  assert.equal((await s.jcb({ customer: "No phone", payLater: true, approve: true, phone: "9876500001" }, s.who.owner)).status, "posted");
  assert.equal((await s.jcb({ payLater: true })).status, "posted", "within the limit");
  // A typed number must be new, also when the owner approves later.
  await assert.rejects(s.jcb({ payLater: true, bill: "VB-000003" }), /already used/);
  await assert.rejects(s.jcb({ payLater: true }, s.who.cashier, { event: { offline: true } }), /connection/);
});
test("JCB entries from the older app still post with a bill, or are refused as before", async () => {
  const s = await digger();
  const older = { load: undefined, book: undefined };
  const ok = await s.jcb(older, s.who.cashier, { event: { format: 3 } });
  assert.equal(ok.status, "posted");
  const [l] = Object.values(s.data.loads);
  assert.deepEqual([l.bill, l.due], ["VB-000001", 190000]);
  await assert.rejects(s.jcb({ ...older, customer: "No phone" }, s.who.cashier, { event: { format: 3 } }), /credit/i);
});

// Printing.
test("printing is recorded, so a second print is a duplicate, and it moves nothing else", async () => {
  const s = await shop();
  const b = await s.bill(2, { paid: 200000 });
  await s.run("count", { amount: 200000 });
  const before = structuredClone(s.data.days[dayOf(1)]);
  await s.run("submitDevice", {}, s.who.cashier);
  s.goTo(2);
  const one = await s.run("printed", { kind: "bill", ref: b.load }, s.who.cashier);
  assert.equal(one.status, "posted");
  assert.equal(s.data.loads[b.load].printed, 1);
  // A print must not undo the drawer count, reopen a finished phone or start a new day.
  assert.deepEqual(s.data.days, { [dayOf(1)]: before });
  assert.equal(s.data.settings.activeDay.day, dayOf(1));
  assert.equal(s.data.devices["cashier-phone"].submitted, dayOf(1));
  await s.run("printed", { kind: "bill", ref: b.load }, s.who.owner);
  assert.equal(s.data.loads[b.load].printed, 2);
  await s.run("printed", { kind: "receipt", ref: b.id }, s.who.cashier);
  assert.equal(s.data.receipts[b.id].printed, 1);
  assert.deepEqual([s.drawer, s.due(b.load)], [200000, 0]);
  // Every item with the same bill number is on the same paper.
  const { bill } = s.data.loads[b.load];
  const second = await s.bill(1, { newCustomer: false, bill, paid: 100000 }, s.who.cashier, { day: 1 });
  assert.equal(second.status, "posted");
  await s.run("printed", { kind: "bill", ref: second.load });
  assert.deepEqual([b, second].map((x) => s.data.loads[x.load].printed), [3, 1]);
});
test("a waiting bill cannot be printed as a bill, and a driver prints only their own receipts", async () => {
  const s = await shop();
  const w = await s.bill(5, { payLater: true, phone: "9876500001", paid: 100000 });
  assert.equal(w.status, "waiting");
  await assert.rejects(s.run("printed", { kind: "bill", ref: w.load }), /waiting|not a bill/i);
  await assert.rejects(s.run("printed", { kind: "bill", ref: w.id }), /waiting|not a bill/i);
  // The money was taken, so its receipt can be printed.
  assert.equal((await s.run("printed", { kind: "receipt", ref: w.id }, s.who.cashier)).status, "posted");
  await assert.rejects(s.run("printed", { kind: "receipt", ref: w.id }, s.who.driver), /another role/);
  // A receipt printed with no signal may still be waiting for review. The print is kept.
  const lost = await s.run("printed", { kind: "receipt", ref: "not-here" }, s.who.cashier, { event: { offline: true } });
  assert.equal(lost.status, "posted");
});
test("bills and receipts keep the time they were made, also with no signal", async () => {
  const s = await shop();
  const made = start - 3600000;
  const a = await s.bill(1, { paid: 100000 }, s.who.cashier, { event: { offline: true, created: made } });
  assert.deepEqual([s.data.loads[a.load].at, s.data.receipts[a.id].at], [made, made]);
  // A phone with a wrong clock: use the time the shop received it.
  for (const created of [start + 10 ** 9, start - 5 * 86400000, "x"]) {
    const b = await s.bill(1, { paid: 100000 }, s.who.cashier, { event: { offline: true, created } });
    assert(s.data.loads[b.load].at > start && s.data.loads[b.load].at < start + 86400000);
  }
});
test("the owner chooses the print size; older apps do not clear it, and drivers receive it", async () => {
  const s = await shop();
  const p = { scope: "Pilot", stage: "2" };
  assert.equal(s.data.settings.shop.printSize, "80 mm");
  for (const printSize of ledger.printSizes) await s.run("policy", { ...p, printSize });
  assert.deepEqual(ledger.printSizes, ["80 mm", "58 mm", "A4", "A5"]);
  await assert.rejects(s.run("policy", { ...p, printSize: "Letter" }));
  await s.run("policy", p, s.who.owner, { event: { format: 2 } });
  const seen = await viewFor(memoryStore(s.data), s.who.driver);
  assert.equal(seen.settings.shop.printSize, "A5");
});

// No signal.
test("a credit request made with no signal is decided when it arrives", async () => {
  const s = await shop();
  const offline = { event: { offline: true } };
  const above = await s.bill(9, { paid: 100000, payLater: true, phone: "9876500001" }, s.who.cashier, offline);
  assert.equal(above.status, "waiting");
  assert.equal(s.drawer, 100000);
  const within = await s.bill(2, { customer: "Regular", payLater: true }, s.who.cashier, offline);
  assert.equal(within.status, "posted");
  const owner = await s.bill(9, { customer: "Third", payLater: true, approve: true, phone: "9876500003" }, s.who.owner, offline);
  assert.equal(owner.status, "posted");
  const noPhone = await s.bill(9, { customer: "Fourth", payLater: true }, s.who.cashier, offline);
  assert.equal(noPhone.status, "review", "kept for the owner, not lost");
});
test("reserved credit also needs a phone number, and nothing is lost without one", async () => {
  const s = await shop();
  await s.bill(1, { paid: 100000 });
  await s.run("customer", { customer: "New person", limit: 500000 });
  const r = await s.run("reserveCredit", { customer: "New person", forDevice: "cashier-phone", amount: 300000 });
  const p = { newCustomer: false, reserve: r.id, payLater: true };
  const none = await s.bill(1, p, s.who.cashier, { event: { offline: true } });
  assert.deepEqual([none.status, s.data.reservations[r.id].remaining], ["review", 300000]);
  const ok = await s.bill(1, { ...p, phone: "9876500001" }, s.who.cashier, { event: { offline: true } });
  assert.deepEqual([ok.status, s.data.reservations[r.id].remaining], ["posted", 200000]);
});
test("every new message has Tamil", () => {
  for (const message of [
    "Payment not verified. Do not deliver yet", "Enter the payment or choose Pay later",
    "A phone number is needed to buy on credit", "Enter the UPI or bank reference",
    "Payment exceeds bill", "Bank reference already used", "Invalid receipt phone",
    "Credit requires owner approval", "Owner must explain overdue credit",
    "Approve or refuse the waiting bill first", "This bill was already decided",
    "The unpaid amount has changed. Check the bill again", "This bill has no unverified payment",
    "This money is not kept apart", "Days to pay must be 0 to 365", "Close the earlier day first",
    "This action requires a connection", "This is not a bill yet. Wait for the owner’s approval",
    "Add 1 to 20 items", "Load reference already billed", "Bill reference already used",
    "Use the owner-approved material rate", "Use the registered stock unit",
  ])
    assert.match(say(message, true), /[\u0B80-\u0BFF]/, message);
});
test("the offline credit rules are unchanged", async () => {
  const s = await shop();
  const r = await s.run("reserveCredit", { customer: "Regular", forDevice: "cashier-phone", amount: 300000 });
  const p = { customer: "Regular", site: "Site", material: "Sand", unit: "unit", quantity: 2000, rate: 100000, dueDate: week };
  const a = await s.old("sale", { ...p, load: "R1", reserve: r.id }, s.who.cashier);
  assert.equal(a.status, "posted");
  assert.equal(s.data.reservations[r.id].remaining, 100000);
  await assert.rejects(s.old("sale", { ...p, load: "R2", reserve: r.id }, s.who.cashier), /allowance/);
  await assert.rejects(s.old("sale", { ...p, load: "R3" }, s.who.cashier), /reservation/);
});

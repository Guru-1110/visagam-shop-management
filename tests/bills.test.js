import test from "node:test";
import assert from "node:assert/strict";
import * as ledger from "../functions/ledger.js";
import { say } from "../src/messages.js";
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

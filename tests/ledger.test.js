import test from "node:test";
import assert from "node:assert/strict";
import {
  businessDay,
  collectedOn,
  emptyData,
  memoryStore,
  post,
  salesOn,
} from "../functions/ledger.js";
const now = Date.parse("2026-12-09T05:30:00Z"),
  day = businessDay(new Date(now)),
  tomorrow = "2026-12-10";
async function fixture() {
  let data = emptyData(),
    seq = 0;
  const actor = {
    uid: "father",
    device: "counter",
    role: "owner",
    shop: "visagam",
  };
  const driver = { ...actor, uid: "Kumar", role: "driver", device: "phone1" },
    driver2 = { ...driver, uid: "Ravi", device: "phone2" };
  for (const a of [actor, driver, driver2]) {
    data.members[a.uid] = { id: a.uid, role: a.role, active: true };
    data.devices[a.device] = { id: a.device, uid: a.uid, active: true };
  }
  async function run(type, p = {}, a = actor, opts = {}) {
    const copy = structuredClone(data),
      evt = {
        id: "event-" + ++seq,
        uid: a.uid,
        device: a.device,
        shop: a.shop,
        day,
        type,
        p,
        ...opts,
      };
    const result = await post(memoryStore(copy), evt, a, opts.clock ?? now);
    data = copy;
    return result;
  }
  await run("policy", { scope: "Pilot", stage: "2" });
  await run("customer", {
    customer: "Buyer",
    limit: 10000000,
    collector: "Kumar",
  });
  await run("assignCollector", { customer: "Buyer", collector: "Ravi" });
  await run("book", { book: "A", start: 1, end: 90, collector: "father" });
  await run("book", { book: "B", start: 101, end: 200, collector: "Kumar" });
  await run("book", { book: "C", start: 1, end: 90, collector: "Ravi" });
  await run("material", { material: "Sand", unit: "unit", rate: 300000 });
  const sale = (load, over = {}) =>
    run("sale", {
      bill: load,
      load,
      site: "Site",
      customer: "Buyer",
      material: "Sand",
      unit: "unit",
      quantity: 1000,
      rate: 300000,
      dueDate: day,
      ...over,
    });
  const receipt = (a, amount, serial, extra = {}, opts = {}) =>
    run(
      "receipt",
      {
        customer: "Buyer",
        book: a === driver ? "B" : a === driver2 ? "C" : "A",
        mode: "Cash",
        amount,
        serial,
        ...extra,
      },
      a,
      opts,
    );
  return {
    actor,
    driver,
    driver2,
    run,
    sale,
    receipt,
    get data() {
      return data;
    },
    set(v) {
      data = v;
    },
  };
}
test("IST date rolls at 18:30 UTC", () =>
  assert.equal(businessDay(new Date("2026-12-08T19:00:00Z")), day));
test("offline events arriving out of order allocate once across the oldest loads", async () => {
  const f = await fixture();
  for (const l of ["L1", "L2", "L3"]) await f.sale(l);
  await f.receipt(f.driver2, 200000, 1, {}, { offline: true });
  const result = await f.receipt(f.driver, 400000, 101, {}, { offline: true });
  await f.receipt(f.driver, 400000, 101, {}, { id: result.id, offline: true });
  assert.deepEqual(
    Object.values(f.data.loads).map((l) => l.due),
    [0, 0, 300000],
  );
  assert.equal(f.data.funds.Kumar.balance, 400000);
  assert.equal(f.data.funds.Ravi.balance, 200000);
  assert.equal(Object.keys(f.data.receipts).length, 2);
});
test("duplicate slips go to review, advances allocate when the named bill arrives", async () => {
  const f = await fixture();
  await f.receipt(f.actor, 400000, 1, { target: "L1" });
  assert.equal((await f.receipt(f.actor, 400000, 1)).status, "review");
  await f.sale("L2");
  assert.equal(f.data.loads.L2.due, 300000);
  await f.sale("L1");
  assert.equal(f.data.loads.L1.due, 0);
  assert.equal(Object.values(f.data.receipts)[0].available, 100000);
  assert.equal(f.data.funds.drawer.balance, 400000);
});
test("offline allowance is device-scoped and cannot be spent twice", async () => {
  const f = await fixture();
  await f.run("policy", { scope: "Pilot", stage: "2", askOwner: true });
  await f.run("customer", { customer: "Buyer", limit: 500000 });
  const r = await f.run("reserveCredit", {
    customer: "Buyer",
    forDevice: "counter",
    amount: 500000,
  });
  await f.sale("L1", { reserve: r.id });
  await assert.rejects(
    f.sale("L2", { reserve: r.id, rate: 250000 }),
    /allowance/,
  );
  await assert.rejects(f.sale("L3", { rate: 50000 }), /Credit/);
  await f.sale("L2", {
    reserve: r.id,
    rate: 250000,
    paid: 50000,
    book: "A",
    serial: 5,
  });
  assert.equal(f.data.reservations[r.id].remaining, 0);
  assert.equal(f.data.loads.L2.due, 200000);
});
test("handover changes custody without adding a second customer payment", async () => {
  const f = await fixture();
  await f.receipt(f.driver, 400000, 105);
  await f.run("handover", { from: "Kumar", amount: 350000 });
  assert.equal(f.data.funds.Kumar.balance, 50000);
  assert.equal(f.data.funds.drawer.balance, 350000);
  await f.run("count", { amount: 350000 });
  await f.run("close", { reason: "Owner verified missing slips and phone" });
  assert(f.data.days[day].gaps.includes("B-104"));
  assert.equal(Object.keys(f.data.receipts).length, 1);
});
test("closing locks the saved snapshot; late counted cash consumes the variance once", async () => {
  const f = await fixture();
  await f.run("count", { amount: 10000 });
  await f.run("close", { reason: "Unexpected cash pending slip" });
  const snapshot = structuredClone(f.data.days[day]);
  const late = await f.receipt(f.actor, 10000, 1);
  assert.equal(late.status, "review");
  await f.run(
    "correct",
    { ref: late.id, reason: "Found cash receipt", alreadyCounted: true },
    f.actor,
    { day: tomorrow, clock: now + 86400000 },
  );
  assert.deepEqual(f.data.days[day], snapshot);
  assert.equal(f.data.funds.drawer.balance, 10000);
  assert.equal(Object.values(f.data.receipts)[0].amount, 10000);
});
test("count invalidated by a later receipt; deputy cannot waive missing device", async () => {
  const f = await fixture();
  await f.run("count", { amount: 0 });
  await f.receipt(f.actor, 10000, 1);
  await assert.rejects(f.run("close", {}), /count/);
  await f.run("count", { amount: 10000 });
  await assert.rejects(
    f.run("close", {}, { ...f.actor, role: "deputy" }),
    /Owner exception/,
  );
});
test("cash allocation waits for bank match, duplicate bank reference gets reviewed", async () => {
  const f = await fixture();
  await f.sale("L1");
  const r = await f.receipt(f.actor, 300000, 1, {
    mode: "UPI",
    bankRef: "UPI-42",
  });
  assert.equal(f.data.loads.L1.due, 300000);
  assert.equal(
    (await f.receipt(f.actor, 300000, 2, { mode: "UPI", bankRef: "UPI-42" }))
      .status,
    "review",
  );
  await f.run("verify", { ref: r.id, bankRef: "UTR42" });
  assert.equal(f.data.loads.L1.due, 0);
  assert.equal(f.data.funds.drawer, undefined);
});
test("role and identity boundaries plus opening import idempotence", async () => {
  const f = await fixture();
  await assert.rejects(f.run("refund", {}, f.driver), /role/);
  await assert.rejects(
    f.run("receipt", {}, f.driver, { uid: "father" }),
    /Wrong shop/,
  );
  const opening = {
    kind: "Drawer",
    ref: "signed-001",
    ownerSign: "Owner form 1",
    accountant: "Accountant form 1",
    amount: 50000,
  };
  await f.run("opening", opening);
  await f.run("opening", opening);
  assert.equal(f.data.funds.drawer.balance, 50000);
});
test("stock reservations protect concurrent dispatch and direct supply bypasses godown", async () => {
  const f = await fixture();
  await f.run("adjust", { material: "Sand", quantity: 5000, reason: "Count" });
  await f.run("vehicle", {
    vehicle: "Tractor",
    kind: "Tractor",
    ownership: "Owned",
  });
  await f.sale("L", { quantity: 16000 });
  const base = {
    ref: "D1",
    material: "Sand",
    route: "Godown → customer",
    vehicle: "Tractor",
    driver: "Kumar",
    load: "L",
    quantity: 4000,
  };
  const hold = await f.run("reserveStock", {
    material: "Sand",
    quantity: 4000,
    forDevice: "counter",
  });
  await assert.rejects(f.run("trip", base), /Insufficient stock/);
  await f.run("trip", { ...base, reserve: hold.id });
  await assert.rejects(
    f.run("trip", { ...base, ref: "D2" }),
    /Insufficient stock/,
  );
  await f.run("trip", {
    ...base,
    ref: "D3",
    route: "Quarry → customer",
    newSupplier: "Quarry",
    cost: 100000,
    freight: 20000,
  });
  assert.equal(f.data.stock.Sand.quantity, 1000);
  assert.equal(f.data.suppliers.Quarry.due, 120000);
  const inbound = await f.run("trip", {
    ...base,
    ref: "D4",
    route: "Quarry → godown",
    supplier: "Quarry",
  });
  await f.run("deliver", { ref: inbound.id, evidence: "Slip signed" });
  assert.equal(f.data.stock.Sand.quantity, 5000);
});
test("half-day earnings and two payouts leave the wage settled; undefined idle rate gets review", async () => {
  const f = await fixture();
  await f.run("worker", { worker: "Loadman", basis: "Day", rate: 80000 });
  await f.run("wage", { worker: "Loadman", kind: "Half", ref: "Attendance 1" });
  assert.equal(f.data.workers.Loadman.due, 40000);
  await f.run("payout", { kind: "Wages", subject: "Loadman", amount: 25000 });
  assert.equal(f.data.workers.Loadman.due, 15000);
  await f.run("payout", { kind: "Wages", subject: "Loadman", amount: 15000 });
  assert.equal(f.data.workers.Loadman.due, 0);
  assert.equal(
    (
      await f.run("wage", {
        worker: "Loadman",
        ref: "Attendance 2",
        kind: "Idle",
      })
    ).status,
    "review",
  );
});
test("JCB travel is recorded separately and statutory holds block posting", async () => {
  const f = await fixture();
  await f.run("vehicle", { vehicle: "JCB 1", kind: "JCB", ownership: "Owned" });
  const r = await f.run("jcb", {
    vehicle: "JCB 1",
    customer: "Buyer",
    site: "Site",
    bill: "JCB1",
    dueDate: day,
    minutes: 135,
    breaks: 15,
    travelMinutes: 30,
    distance: 5,
    rate: 90000,
    method: "Free",
  });
  assert.equal(f.data.jobs[r.id].working, 120);
  assert.equal(f.data.jobs[r.id].travelFee, 0);
  assert.equal(f.data.loads.JCB1.total, 180000);
  await f.run("policy", {
    scope: "Pilot",
    requireInvoice: true,
    requireTransport: true,
  });
  await assert.rejects(f.sale("L1"), /document required/);
});

test("billing creates a typed customer and reuses that account on the next bill", async () => {
  const f = await fixture();
  const payment = { customer: "New buyer", paid: 300000, book: "A" };
  await f.sale("first", { ...payment, newCustomer: true, serial: 1 });
  await f.sale("second", { ...payment, serial: 2 });
  assert.equal(f.data.customers["New buyer"].limit, 0);
  assert.equal(f.data.loads.first.customer, f.data.loads.second.customer);
});

const now2 = { format: 2 };
test("paying wages to a name that is not a worker is refused and moves no cash", async () => {
  const f = await fixture();
  await f.run("worker", { worker: "Kumar", basis: "Day", rate: 80000 });
  await f.run("wage", { worker: "Kumar", kind: "Full", ref: "Day 1" });
  await assert.rejects(
    f.run("payout", { kind: "Wages", subject: "Kumaran", amount: 80000 }, f.actor, now2),
    /worker/,
  );
  assert.equal(f.data.funds.drawer, undefined);
  await f.run("payout", { kind: "Wages", subject: "kumar", amount: 80000 }, f.actor, now2);
  assert.equal(f.data.workers.Kumar.due, 0);
  // Setting the rate again with different capitals must not create a second worker.
  await f.run("worker", { worker: "KUMAR", basis: "Day", rate: 90000 });
  assert.deepEqual(Object.keys(f.data.workers), ["Kumar"]);
});
test("only the owner adds a supplier, and different capitals do not make a second one", async () => {
  const f = await fixture(),
    cashier = { ...f.actor, uid: "devi", role: "cashier", device: "till" };
  const pay = (p, who = f.actor) =>
    f.run("payout", { kind: "Supplier", amount: 10000, ...p }, who, now2);
  await assert.rejects(pay({ subject: "Blue Quarry" }), /supplier/);
  await assert.rejects(pay({ newSupplier: "Blue Quarry" }, cashier), /owner/);
  await pay({ newSupplier: "Blue Quarry" });
  await pay({ newSupplier: "blue quarry" });
  await pay({ subject: "Blue Quarry" }, cashier);
  assert.deepEqual(Object.keys(f.data.suppliers), ["Blue Quarry"]);
  assert.equal(f.data.suppliers["Blue Quarry"].due, -30000);
  assert.equal(Object.values(f.data.payouts)[0].subject, "Blue Quarry");
});
test("a trip needs an active staff driver or a named outside driver", async () => {
  const f = await fixture();
  await f.run("vehicle", { vehicle: "Lorry", kind: "Lorry", ownership: "Hired" });
  const trip = (ref, p) =>
    f.run("trip", {
      ref, route: "Quarry → godown", vehicle: "Lorry", material: "Sand",
      quantity: 1000, newSupplier: "Quarry", ...p,
    }, f.actor, now2);
  await assert.rejects(trip("D1", { driver: "Nobody" }), /driver/);
  await assert.rejects(trip("D1", { driver: "father" }), /driver/);
  // A blank name must not pick the only driver who has no name yet.
  f.data.members.Ravi.name = "Ravi";
  await assert.rejects(trip("D1", { driver: "" }), /driver/);
  await assert.rejects(trip("D1", {}), /driver/);
  await assert.rejects(trip("D1", { outsideDriver: " " }), /Driver name/);
  f.data.members.Ravi.active = false;
  await assert.rejects(trip("D1", { driver: "Ravi" }), /driver/);
  const outside = await trip("D1", { outsideDriver: "Raju" });
  assert.equal(f.data.trips[outside.id].driver, "");
  assert.equal(f.data.trips[outside.id].outsideDriver, "Raju");
  const staff = await trip("D2", { driver: "Kumar" });
  assert.equal(f.data.trips[staff.id].driver, "Kumar");
});
test("opening driver cash belongs to the driver, not to a typed name", async () => {
  const f = await fixture();
  f.data.members.Kumar.name = "Kumar S";
  const cash = (ref, subject) =>
    f.run("opening", {
      kind: "Driver cash", ref, subject, amount: 5000, ownerSign: "a", accountant: "b",
    }, f.actor, now2);
  await cash("O1", "kumar s");
  await assert.rejects(cash("O2", "Unknown"), /driver/);
  assert.equal(f.data.funds.Kumar.balance, 5000);
});

const later = { day: tomorrow, clock: now + 86400000 };
const reason = "Typed wrongly";
test("cancelling a bill clears its loads and keeps the money as the customer's advance", async () => {
  const f = await fixture();
  await f.sale("L1", { bill: "B1" });
  await f.sale("L2", { bill: "B1", paid: 100000, book: "A", serial: 1 });
  assert.equal(salesOn(f.data, day), 600000);
  await assert.rejects(f.run("cancelBill", { ref: "L1" }), /reason/);
  await assert.rejects(f.run("cancelBill", { ref: "L1", reason }, f.driver), /role/);
  const events = structuredClone(f.data.events);
  const c = await f.run("cancelBill", { ref: "L1", reason });
  for (const id of ["L1", "L2"]) {
    assert.equal(f.data.loads[id].due, 0);
    assert.equal(f.data.loads[id].total, 300000);
    assert.equal(f.data.loads[id].cancelled, c.id);
  }
  const [receipt] = Object.values(f.data.receipts);
  assert.equal(receipt.available, 100000);
  assert.deepEqual(receipt.allocations, {});
  assert.equal(f.data.funds.drawer.balance, 100000);
  assert.equal(salesOn(f.data, day), 0);
  assert.equal(collectedOn(f.data, day), 100000);
  await assert.rejects(f.run("cancelBill", { ref: "L2", reason }), /already cancelled/);
  // Posted entries are untouched; the correction is one more entry.
  const { [c.id]: added, ...rest } = f.data.events;
  assert.deepEqual(rest, events);
  assert.equal(added.p.reason, reason);
  // The advance pays the corrected bill, and can be refunded instead.
  await f.sale("L3", { bill: "B2" });
  assert.equal(f.data.loads.L3.due, 200000);
  const { p } = Object.values(f.data.events).find((e) => e.p.load === "L1");
  await assert.rejects(
    f.run("sale", { ...p, load: "L4" }, f.actor, now2),
    /cancelled/,
  );
});
test("money freed by a cancelled bill pays the customer's other dues first", async () => {
  const f = await fixture();
  await f.sale("L1");
  await f.receipt(f.actor, 300000, 1, { target: "L1" });
  await f.sale("L2");
  await f.run("cancelBill", { ref: "L1", reason });
  assert.equal(f.data.loads.L2.due, 0);
  assert.equal(Object.values(f.data.receipts)[0].available, 0);
});
test("cancelling returns the day's offline credit, but not credit already released", async () => {
  const f = await fixture(),
    till = { ...f.actor, uid: "devi", role: "cashier", device: "till" };
  f.data.members.devi = { id: "devi", role: "cashier", active: true };
  f.data.devices.till = { id: "till", uid: "devi", active: true };
  await f.run("customer", { customer: "Buyer", limit: 500000 });
  const credit = (amount) =>
    f.run("reserveCredit", { customer: "Buyer", forDevice: "till", amount });
  const r = await credit(300000);
  const sell = (load) =>
    f.run("sale", {
      load, bill: load, site: "Site", customer: "Buyer", material: "Sand", unit: "unit",
      quantity: 1000, rate: 300000, dueDate: day, reserve: r.id,
    }, till, { offline: true });
  await sell("L1");
  assert.equal(f.data.reservations[r.id].remaining, 0);
  await f.run("cancelBill", { ref: "L1", reason });
  assert.equal(f.data.reservations[r.id].remaining, 300000);
  await sell("L2");
  await f.run("submitDevice", {}, till);
  await f.run("releaseCredit", { ref: r.id });
  await f.run("cancelBill", { ref: "L2", reason });
  assert.equal(f.data.reservations[r.id].remaining, 0);
  await credit(500000);
});
test("a dispatched bill needs its stock back before it can be cancelled", async () => {
  const f = await fixture();
  await f.run("adjust", { material: "Sand", quantity: 5000, reason: "Count" });
  await f.run("vehicle", { vehicle: "Tractor", kind: "Tractor", ownership: "Owned" });
  await f.sale("L1", { quantity: 3000 });
  const trip = (ref, quantity, opts) =>
    f.run("trip", {
      ref, quantity, material: "Sand", route: "Godown → customer",
      vehicle: "Tractor", driver: "Kumar", load: "L1",
    }, f.actor, opts);
  const sent = await trip("D1", 3000);
  await assert.rejects(f.run("cancelBill", { ref: "L1", reason }), /returned stock/);
  const back = (quantity) =>
    f.run("returnStock", { material: "Sand", quantity, load: "L1", reason: "Came back" });
  await back(1000);
  await assert.rejects(f.run("cancelBill", { ref: "L1", reason }), /returned stock/);
  await assert.rejects(back(2001), /more than was sent/);
  await back(2000);
  assert.equal(f.data.stock.Sand.quantity, 5000);
  // Stock that came back can go out again.
  await trip("D2", 1000);
  await back(1000);
  await f.run("cancelBill", { ref: "L1", reason });
  assert.equal(f.data.trips[sent.id].status, "Returned");
  await assert.rejects(trip("D3", 1000, { format: 2 }), /cancelled/);
  assert.equal((await trip("D3", 1000, { offline: true })).status, "review");
});
test("a payment waiting on a phone for a cancelled bill becomes the customer's advance", async () => {
  const f = await fixture();
  await f.sale("L1");
  await f.run("cancelBill", { ref: "L1", reason });
  const r = await f.receipt(f.driver, 300000, 101, { target: "L1" }, { offline: true });
  assert.equal(r.status, "posted");
  await f.sale("L2");
  assert.equal(f.data.loads.L2.due, 0);
  // A bill made offline under the cancelled number is kept for the owner, not lost.
  const bill = await f.run("sale", {
    ...f.data.events[Object.keys(f.data.events).find((id) => f.data.events[id].p.load === "L1")].p,
    load: "L9",
  }, f.actor, { offline: true });
  assert.equal(bill.status, "review");
});
test("cancelling a JCB bill takes it out of the machine's earnings", async () => {
  const f = await fixture();
  await f.run("vehicle", { vehicle: "JCB 1", kind: "JCB", ownership: "Owned" });
  const job = await f.run("jcb", {
    vehicle: "JCB 1", customer: "Buyer", site: "Site", dueDate: day, minutes: 60,
    breaks: 0, travelMinutes: 0, distance: 0, rate: 90000, method: "Free",
  });
  const c = await f.run("cancelBill", { ref: f.data.jobs[job.id].bill, reason });
  assert.equal(f.data.jobs[job.id].cancelled, c.id);
});
test("reversing a receipt puts the dues back and takes the cash out", async () => {
  const f = await fixture();
  await f.sale("L1");
  const r = await f.receipt(f.actor, 200000, 1);
  await assert.rejects(f.run("reverseReceipt", { ref: r.id }), /reason/);
  await assert.rejects(f.run("reverseReceipt", { ref: r.id, reason }, f.driver), /role/);
  const c = await f.run("reverseReceipt", { ref: r.id, reason });
  assert.equal(f.data.loads.L1.due, 300000);
  assert.equal(f.data.funds.drawer.balance, 0);
  assert.equal(f.data.receipts[r.id].reversed, c.id);
  assert.equal(f.data.receipts[r.id].amount, 200000);
  assert.equal(collectedOn(f.data, day), 0);
  await assert.rejects(f.run("reverseReceipt", { ref: r.id, reason }), /already reversed/);
  // The slip keeps its number, so it is not missing, and cannot be used again.
  assert.equal(f.data.books.A.used[1], r.id);
  assert.equal((await f.receipt(f.actor, 20000, 1)).status, "review");
  await f.receipt(f.actor, 20000, 2);
  assert.equal(f.data.loads.L1.due, 280000);
});
test("a reversed receipt's dues are paid by the customer's other advance", async () => {
  const f = await fixture();
  await f.sale("L1");
  const wrong = await f.receipt(f.actor, 300000, 1);
  await f.receipt(f.actor, 300000, 2);
  await f.run("reverseReceipt", { ref: wrong.id, reason });
  assert.equal(f.data.loads.L1.due, 0);
});
test("reversing takes cash from the driver first, then the drawer", async () => {
  const f = await fixture();
  const r = await f.receipt(f.driver, 500000, 101);
  await f.run("handover", { from: "Kumar", amount: 50000 });
  await f.run("reverseReceipt", { ref: r.id, reason });
  assert.equal(f.data.funds.Kumar.balance, 0);
  assert.equal(f.data.funds.drawer.balance, 0);
});
test("a reversed bank payment frees its reference and never moves cash", async () => {
  const f = await fixture();
  await f.sale("L1");
  const upi = { mode: "UPI", bankRef: "UPI-1" };
  const r = await f.receipt(f.actor, 300000, 1, upi);
  await f.run("verify", { ref: r.id, bankRef: "UTR1" });
  await f.run("reverseReceipt", { ref: r.id, reason });
  assert.equal(f.data.funds.drawer, undefined);
  assert.equal(f.data.loads.L1.due, 300000);
  const again = await f.receipt(f.actor, 30000, 2, upi);
  assert.equal(again.status, "posted");
  assert.equal((await f.run("verify", { ref: again.id, bankRef: "UTR1" })).status, "posted");
  const waiting = await f.receipt(f.actor, 30000, 3, { mode: "UPI", bankRef: "UPI-2" });
  await f.run("reverseReceipt", { ref: waiting.id, reason });
  await assert.rejects(f.run("verify", { ref: waiting.id, bankRef: "UTR2" }), /reversed/);
  assert.equal(collectedOn(f.data, day), 30000);
  await f.run("count", { amount: 0 });
  await f.run("close", { reason: "Slips checked" });
  assert.deepEqual(f.data.days[day].pendingBank, []);
});
test("a receipt that was partly refunded cannot be reversed", async () => {
  const f = await fixture();
  const r = await f.receipt(f.actor, 100000, 1);
  await f.run("refund", { ref: r.id, amount: 10000, reason: "Asked for it" });
  await assert.rejects(f.run("reverseReceipt", { ref: r.id, reason }), /refunded/);
});
test("after a close, corrections post in the open day and the closed day stays as signed", async () => {
  const f = await fixture();
  await f.sale("L1");
  const r = await f.receipt(f.actor, 100000, 1);
  await f.run("count", { amount: 100000 });
  await f.run("close", { reason: "Phones checked" });
  const signed = structuredClone(f.data.days[day]);
  await f.run("cancelBill", { ref: "L1", reason }, f.actor, later);
  await f.run("reverseReceipt", { ref: r.id, reason }, f.actor, later);
  assert.deepEqual(f.data.days[day], signed);
  assert.equal(salesOn(f.data, day), 300000);
  assert.equal(salesOn(f.data, tomorrow), -300000);
  assert.equal(collectedOn(f.data, day), 100000);
  assert.equal(collectedOn(f.data, tomorrow), -100000);
  assert.equal(f.data.funds.drawer.balance, 0);
});
// The typed amount, the real amount, and the difference the close already recorded.
for (const [typed, real, part] of [
  [500000, 50000, { closedShort: 450000 }],
  [50000, 500000, { closedExtra: 450000 }],
])
  test(`a wrong receipt of ${typed / 100} rupees in a closed day is not counted twice`, async () => {
    const f = await fixture();
    const r = await f.receipt(f.actor, typed, 1);
    await f.run("count", { amount: real });
    await f.run("close", { reason: "Cash does not match" });
    assert.equal(f.data.funds.drawer.balance, real);
    const undo = (extra) =>
      f.run("reverseReceipt", { ref: r.id, reason, ...extra }, f.actor, later);
    const [field, amount] = Object.entries(part)[0];
    await assert.rejects(undo({ [field]: amount + 100 }), /day close/);
    await undo(part);
    await f.receipt(f.actor, real, 2, {}, later);
    assert.equal(f.data.funds.drawer.balance, real);
  });
test("the same shortage cannot be used for two receipts", async () => {
  const f = await fixture();
  const a = await f.receipt(f.actor, 100000, 1),
    b = await f.receipt(f.actor, 100000, 2);
  await f.run("count", { amount: 100000 });
  await f.run("close", { reason: "Short" });
  const undo = (r) =>
    f.run("reverseReceipt", { ref: r.id, reason, closedShort: 100000 }, f.actor, later);
  await undo(a);
  await assert.rejects(undo(b), /day close/);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  businessDay,
  emptyData,
  memoryStore,
  post,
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
    supplier: "Quarry",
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

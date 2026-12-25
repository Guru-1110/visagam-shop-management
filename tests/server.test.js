import test from "node:test";
import assert from "node:assert/strict";
import { fakeSupabase } from "./support/fake-supabase.mjs";

async function open(t) {
  const shop = await fakeSupabase();
  t.after(shop.close);
  const owner = shop.addUser("owner@example.test", { role: "owner" });
  const cashier = shop.addUser("cashier@example.test", { role: "cashier" });
  const driver = shop.addUser("driver@example.test", { role: "driver" });
  shop.put("settings", "shop", { scope: "Pilot", stage: "2" });
  return { shop, owner, cashier, driver };
}

test("an expired sign-in is reported separately from a refused device", async (t) => {
  const { shop, owner } = await open(t);
  assert.equal((await shop.call(owner, "workspace")).status, 200);
  const expired = await shop.call(owner, "workspace", {}, { signedIn: false });
  assert.equal(expired.status, 401);
  const refused = await shop.call({ ...owner, device: "another-phone" }, "workspace");
  assert.equal(refused.status, 403);
});
test("a busy sign-in service is a temporary problem, not a refusal", async (t) => {
  const { shop, owner } = await open(t);
  for (const status of [429, 500]) {
    shop.state.authStatus = status;
    assert.equal((await shop.call(owner, "workspace")).status, 503);
  }
});

test("staff and devices have names, and old forms that send none keep them", async (t) => {
  const { shop, owner, driver } = await open(t);
  const set = (p) => shop.call(owner, "staffAccess", { active: true, ...p });
  const person = { kind: "member", id: driver.uid, role: "driver" };
  const device = { kind: "device", id: driver.device, uid: driver.uid };
  assert.equal((await set({ ...person, name: "Kumar" })).status, 200);
  assert.equal((await set({ ...device, name: "Tractor phone" })).status, 200);
  assert.equal((await set(person)).status, 200);
  assert.equal((await set(device)).status, 200);
  const data = await shop.view(owner);
  assert.equal(data.members[driver.uid].name, "Kumar");
  assert.equal(data.devices[driver.device].name, "Tractor phone");
  const blank = await set({ ...person, name: "  " });
  assert.equal(blank.status, 422);
});
test("two active people cannot share a name", async (t) => {
  const { shop, owner, driver, cashier } = await open(t);
  const set = (id, role, name) =>
    shop.call(owner, "staffAccess", { kind: "member", id, role, name, active: true });
  await set(driver.uid, "driver", "Kumar");
  const second = await set(cashier.uid, "cashier", "kumar ");
  assert.equal(second.status, 422);
  assert.match(second.body.error, /already in use/);
});
test("the owner can set their own name but not change their own role", async (t) => {
  const { shop, owner } = await open(t);
  const own = { kind: "member", id: owner.uid, role: "cashier", active: false };
  assert.equal((await shop.call(owner, "staffAccess", own)).status, 403);
  await shop.call(owner, "staffAccess", { ...own, name: "Appa" });
  assert.deepEqual(shop.table("members")[owner.uid], {
    id: owner.uid,
    role: "owner",
    active: true,
    name: "Appa",
  });
});
test("a driver receives only their own name", async (t) => {
  const { shop, owner, driver, cashier } = await open(t);
  for (const [who, role, name] of [[driver, "driver", "Kumar"], [cashier, "cashier", "Devi"]])
    await shop.call(owner, "staffAccess", { kind: "member", id: who.uid, role, name, active: true });
  assert.deepEqual(Object.values((await shop.view(driver)).members).map((m) => m.name), ["Kumar"]);
  assert.equal((await shop.view(cashier)).members[driver.uid].name, "Kumar");
});

async function yard(t) {
  const all = await open(t),
    { shop, owner, driver } = all;
  const run = async (type, p) => {
    const r = await shop.post(owner, type, p);
    assert.equal(r.status, 200, type + ": " + r.body.error);
    return r;
  };
  await shop.call(owner, "staffAccess", {
    kind: "member", id: driver.uid, role: "driver", name: "Kumar", active: true,
  });
  await run("vehicle", { vehicle: "Tractor 1", kind: "Tractor", ownership: "Owned" });
  await run("material", { material: "Sand", unit: "unit", rate: 100000 });
  await run("worker", { worker: "Loadman", basis: "Day", rate: 80000 });
  const load = (ref, extra) => ({
    ref, route: "Quarry → godown", vehicle: "Tractor 1", material: "Sand",
    quantity: 1000, cost: 50000, ...extra,
  });
  await run("opening", {
    kind: "Supplier due", ref: "S1", subject: "Blue Quarry", amount: 0,
    ownerSign: "a", accountant: "b",
  });
  return { ...all, run, load };
}
test("a driver sees a trip chosen from the staff list, and not an outside driver's trip", async (t) => {
  const { shop, driver, run, load } = await yard(t);
  const own = await run("trip", load("D1", { driver: driver.uid, supplier: "Blue Quarry" }));
  await run("trip", load("D2", { outsideDriver: "Kumar", supplier: "Blue Quarry" }));
  assert.deepEqual(Object.keys((await shop.view(driver)).trips), [own.id]);
  assert.equal((await shop.post(driver, "deliver", { ref: own.id, evidence: "Signed" })).status, 200);
});
test("a cashier can choose a worker without seeing rates or dues", async (t) => {
  const { shop, cashier } = await yard(t);
  const { workers } = await shop.view(cashier);
  assert.deepEqual(workers, { Loadman: { id: "Loadman" } });
  const paid = await shop.post(cashier, "payout", { kind: "Wages", subject: "Loadman", amount: 30000 }, { format: 2 });
  assert.equal(paid.status, 200);
  assert.equal(shop.table("workers").Loadman.due, -30000);
});
test("entries saved on phones before the update still sync, and unknown names go to review", async (t) => {
  const { shop, owner, cashier, driver, load } = await yard(t);
  // The old app sent typed names and no format number.
  const old = (who, type, p) => shop.post(who, type, p, { offline: true });
  const good = [
    await old(owner, "trip", load("D1", { driver: "kumar", supplier: "blue quarry" })),
    await old(cashier, "payout", { kind: "Wages", subject: "loadman ", amount: 20000 }),
    await old(cashier, "payout", { kind: "Fuel", subject: "Any bunk", amount: 10000 }),
  ];
  const unknown = [
    await old(owner, "trip", load("D2", { driver: "Raju", supplier: "Blue Quarry" })),
    await old(owner, "trip", load("D3", { driver: "Kumar", supplier: "New Quarry" })),
    await old(cashier, "payout", { kind: "Wages", subject: "Ravi", amount: 5000 }),
    await old(cashier, "payout", { kind: "Supplier", subject: "New Quarry", amount: 5000 }),
  ];
  assert.deepEqual(good.map((r) => [r.status, r.body.status]), Array(3).fill([200, "posted"]));
  assert.deepEqual(unknown.map((r) => [r.status, r.body.status]), Array(4).fill([200, "review"]));
  assert.equal(shop.table("trips")[good[0].id].driver, driver.uid);
  assert.equal(shop.table("workers").Loadman.due, -20000);
  // Nothing moves for an entry in review, and its details are kept.
  assert.equal(shop.table("funds").drawer.balance, -30000);
  assert.equal(shop.table("suppliers")["Blue Quarry"].due, 50000);
  assert.equal(shop.table("suppliers")["New Quarry"], undefined);
  assert.equal(shop.table("reviews")[unknown[2].id].p.subject, "Ravi");
  // The slip number is still free, so the owner can enter the trip again.
  const again = await shop.post(owner, "trip", load("D2", { outsideDriver: "Raju", supplier: "Blue Quarry" }), { format: 2 });
  assert.equal(again.body.status, "posted");
});
test("a driver receives the shop's stage, so their app shows the trips page", async (t) => {
  const { shop, driver } = await open(t);
  shop.put("settings", "activeDay", { day: "2026-12-01" });
  assert.deepEqual((await shop.view(driver)).settings, { shop: { id: "shop", stage: "2" } });
});
test("cancelling and reversing work through the server, for the owner only", async (t) => {
  const { shop, owner, cashier, run } = await yard(t);
  await run("customer", { customer: "Buyer", limit: 1000000 });
  await run("book", { book: "A", collector: cashier.uid, start: 1, end: 9 });
  const bill = (load, paid) =>
    shop.post(cashier, "sale", {
      load, customer: "Buyer", site: "Site", material: "Sand", unit: "unit", quantity: 2000,
      rate: 100000, dueDate: "2026-12-31", ...paid,
    }, { format: 2 });
  const first = await bill("L1", { paid: 50000, book: "A", serial: 1 });
  assert.equal(first.status, 200);
  assert.equal((await bill("L2")).status, 200);
  const reason = "Wrong customer";
  assert.equal((await shop.post(cashier, "cancelBill", { ref: "L1", reason })).status, 422);
  const id = (await run("cancelBill", { ref: "L1", reason })).id;
  assert.deepEqual(
    Object.values(shop.table("loads")).map((l) => [l.due, l.cancelled || ""]),
    [[0, id], [150000, ""]],
  );
  // The same entry sent again changes nothing.
  const event = { ...shop.table("events")[id], shop: "visagam" };
  assert.equal((await shop.call(owner, "submitEvent", { event })).body.status, "posted");
  await run("reverseReceipt", { ref: first.id, reason });
  assert.equal(shop.table("loads").L2.due, 200000);
  assert.equal(shop.table("funds").drawer.balance, 0);
});
test("a cashier's credit bill waits on the server until the owner approves it", async (t) => {
  const { shop, owner, cashier, driver, run } = await yard(t);
  await run("policy", { scope: "Pilot", stage: "2", askOwner: true });
  await run("book", { book: "A", collector: cashier.uid, start: 1, end: 9 });
  const asked = await shop.post(cashier, "sale", {
    load: "L1", customer: "New person", newCustomer: true, site: "Site", material: "Sand", unit: "unit",
    quantity: 5000, rate: 100000, dueDate: "2026-12-31", paid: 100000, book: "A", serial: 1,
    payLater: true, phone: "9876500001",
  }, { format: 3 });
  assert.deepEqual([asked.status, asked.body.status], [200, "waiting"]);
  assert.equal(shop.table("funds").drawer.balance, 100000);
  const seen = await shop.view(cashier);
  assert.equal(seen.approvals[asked.id].status, "waiting");
  assert(!JSON.stringify(seen).includes("9876500001"));
  assert.deepEqual((await shop.view(driver)).approvals, {});
  const yes = { ref: asked.id, amount: 400000, dueDate: "2026-12-31" };
  assert.equal((await shop.post(cashier, "approveBill", yes, { format: 3 })).status, 422);
  assert.equal((await shop.post(owner, "approveBill", yes, { format: 3 })).body.status, "posted");
  assert.deepEqual([shop.table("loads").L1.due, shop.table("loads").L1.approval.by], [400000, owner.uid]);
  assert.equal((await shop.view(cashier)).approvals[asked.id].bill, shop.table("loads").L1.bill);
});

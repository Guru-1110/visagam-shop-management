// Who may do and see what, checked on the real server function. The lists are written out here,
// so a change to the rules of a role is always noticed.
import test from "node:test";
import assert from "node:assert/strict";
import { businessDay, roles } from "../functions/ledger.js";
import { fakeSupabase } from "./support/fake-supabase.mjs";
const people = ["owner", "deputy", "cashier", "driver"];
const may = {
  owner: Object.keys(roles),
  // The deputy checks the money and closes the day. They make no bills and change no rates.
  deputy: ["verify", "notReceived", "allowDelivery", "handover", "submitDevice", "count", "close", "printed"],
  cashier: [
    "sale", "jcb", "receipt", "payout", "promise", "submitDevice", "count", "reserveStock", "trip", "deliver",
    "discrepancy", "hire", "vehicleCost", "printed", "markBook",
  ],
  driver: ["receipt", "submitDevice", "deliver", "discrepancy", "printed", "markBook"],
};
async function open(t, settings = {}) {
  const shop = await fakeSupabase();
  t.after(shop.close);
  const who = Object.fromEntries(people.map((role) => [role, shop.addUser(role + "@example.test", { role })]));
  shop.put("settings", "shop", { scope: "Pilot", stage: "2", ...settings });
  const must = async (role, type, p, more) => {
    const r = await shop.post(who[role], type, p, { format: 4, ...more });
    assert.equal(r.status, 200, `${role} ${type}: ${r.body.error}`);
    return r.id;
  };
  return { shop, who, must };
}

test("each role can do only its own work, and the server refuses the rest", async (t) => {
  const { shop, who } = await open(t);
  for (const role of people) {
    for (const type of Object.keys(roles)) {
      if (type === "messageRetry") continue; // This server sends no SMS.
      const { status, body } = await shop.post(who[role], type, {}, { format: 4 }),
        refused = status === 422 && body.error === "This action requires another role";
      assert.equal(refused, !may[role].includes(type), `${role} ${type}: ${status} ${body.error}`);
    }
  }
  // Rates, cancelling, credit and settings stay with the owner.
  for (const type of ["policy", "material", "customer", "cancelBill", "reverseReceipt", "refund", "writeoff", "adjust", "importCustomers"])
    assert.deepEqual(roles[type], ["owner"], type);
});
test("only the owner gives access, takes it away, or gets a backup", async (t) => {
  const { shop, who } = await open(t);
  const access = { kind: "member", id: "someone", role: "deputy", active: true };
  for (const role of ["deputy", "cashier", "driver"]) {
    assert.equal((await shop.call(who[role], "staffAccess", access)).status, 403);
    assert.equal((await shop.call(who[role], "staffAccess", { ...access, id: who[role].uid, role: "owner" })).status, 403);
    assert.equal((await shop.call(who[role], "backup")).status, 403);
  }
  // Even the owner cannot make a second owner here.
  assert.equal((await shop.call(who.owner, "staffAccess", { ...access, role: "owner" })).status, 403);
  // A blocked person, a blocked phone and another person's phone are out at once.
  assert.equal((await shop.call({ ...who.cashier, device: who.driver.device }, "workspace")).status, 403);
  await shop.call(who.owner, "staffAccess", { kind: "device", id: who.driver.device, uid: who.driver.uid, active: false });
  assert.equal((await shop.call(who.driver, "workspace")).status, 403);
  await shop.call(who.owner, "staffAccess", { kind: "member", id: who.cashier.uid, role: "cashier", active: false });
  for (const method of ["workspace", "backup", "readEvidence", "referRejected"])
    assert.equal((await shop.call(who.cashier, method, { ref: "x" })).status, 403);
});
test("phone numbers, wages, costs and the owner's lists are never sent to another role", async (t) => {
  const { shop, who, must } = await open(t, { askOwner: true }),
    dueDate = businessDay();
  const numbers = ["9876500001", "9876500002", "9876500003", "9876500004", "9876500005"];
  await must("owner", "material", { material: "Sand", unit: "unit", rate: 100000 });
  await must("owner", "vehicle", { vehicle: "Tractor", kind: "Tractor", ownership: "Owned" });
  await must("owner", "worker", { worker: "Loadman", basis: "Day", rate: 81234 });
  await must("owner", "customer", { customer: "Saved", limit: 100000, phone: numbers[0] });
  const list = await must("owner", "importCustomers", {
    rows: [{ customer: "Listed", phone: numbers[1], limit: null, due: 500, dueDate, bill: "OLD-1", lang: "Tamil" }],
  });
  await must("owner", "book", { book: "C", collector: who.cashier.uid, start: 1, end: 20 });
  const sale = (customer, phone, more) => ({
    customer, newCustomer: true, phone, site: "Site", load: "L-" + customer, dueDate, material: "Sand", unit: "unit",
    quantity: 1000, rate: 100000, ...more,
  });
  // One paid bill, one that waits for the owner, and one from a phone with no signal.
  await must("cashier", "sale", sale("Paid", numbers[2], { paid: 100000, book: "C", serial: 1 }));
  await must("cashier", "sale", sale("Waits", numbers[3], { payLater: true }));
  await must("cashier", "sale", sale("Offline", numbers[4], { payLater: true }), { offline: true });
  await must("cashier", "vehicleCost", { subject: "Tractor", costType: "Fuel", amount: 65432 });
  await must("owner", "wage", { worker: "Loadman", kind: "Full", ref: "W-1" });
  await must("owner", "opening", { kind: "Unpaid wage", ref: "O-1", subject: "Loadman", amount: 71234, dueDate, ownerSign: "x", accountant: "y" });
  assert.equal((await shop.call(who.owner, "backup")).status, 200);
  const owner = JSON.stringify((await shop.call(who.owner, "workspace", { stamp: null })).body);
  for (const n of numbers) assert(owner.includes(n), "the owner sees " + n);
  for (const role of ["deputy", "cashier", "driver"])
    for (const payload of [{ stamp: null }, {}]) {
      const { data } = (await shop.call(who[role], "workspace", payload)).body,
        seen = JSON.stringify(data);
      for (const n of numbers) assert(!seen.includes(n), role + " is sent a phone number");
      assert(!seen.includes("81234") && !seen.includes("71234"), role + " is sent what a worker earns");
      if (role === "driver") assert(!seen.includes("65432"), "a driver is sent a cost");
      assert.deepEqual([data.wages, data.costs, data.reviews, data.evidence].map((x) => Object.keys(x || {}).length), [0, 0, 0, 0]);
      assert.equal(data.settings.backupDownload, undefined);
    }
  // The imported list is kept with the entry's files. It has phone numbers, so it is not a file for staff.
  for (const role of ["deputy", "cashier", "driver"]) {
    const { status, body } = await shop.call(who[role], "readEvidence", { ref: list });
    assert.equal(status, 403, role + ": " + JSON.stringify(body).slice(0, 80));
  }
});
test("a photo on an entry: a driver opens only their own", async (t) => {
  const { shop, who, must } = await open(t);
  await must("owner", "book", { book: "C", collector: who.cashier.uid, start: 1, end: 20 });
  await must("owner", "customer", { customer: "Saved", limit: 0, phone: "" });
  const id = await must("cashier", "receipt", { customer: "Saved", mode: "Cash", amount: 100, book: "C", serial: 1 }, {
    attachment: { filename: "a.png", mime: "image/png", base64: "AAAA" },
  });
  assert.equal((await shop.call(who.cashier, "readEvidence", { ref: id })).body.base64, "AAAA");
  assert.equal((await shop.call(who.driver, "readEvidence", { ref: id })).status, 403);
  assert.equal((await shop.call(who.owner, "readEvidence", { ref: "none" })).status, 403);
});

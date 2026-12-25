// A phone gets everything once, and after that only what has changed.
import test from "node:test";
import assert from "node:assert/strict";
import { businessDay, slipUsed } from "../functions/ledger.js";
import { mergeView } from "../src/sync.js";
import { fakeSupabase } from "./support/fake-supabase.mjs";
import { quarter } from "./support/quarter.mjs";
const plain = (x) => JSON.parse(JSON.stringify(x));
async function open(t) {
  const shop = await fakeSupabase();
  t.after(shop.close);
  shop.put("settings", "shop", { scope: "Pilot", stage: "2" });
  const who = {};
  for (const role of ["owner", "deputy", "cashier", "driver"]) who[role] = shop.addUser(role + "@example.test", { role, name: role });
  who.driver2 = shop.addUser("driver2@example.test", { role: "driver", name: "driver two" });
  return { shop, who };
}
// A phone that keeps its records and asks only for what is new.
function phone(shop, who) {
  let saved = { stamp: null };
  return {
    async sync() {
      const answer = await shop.call(who, "workspace", { stamp: saved.stamp });
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      saved = mergeView(saved, plain(answer.body));
      return { bytes: answer.bytes, full: !answer.body.changes };
    },
    get data() { return saved.data; },
    get stamp() { return saved.stamp; },
    set stamp(v) { saved.stamp = v; },
  };
}
test("one new bill on a 90-day ledger uses less than 20 KB, and nothing new uses less than 1 KB", async (t) => {
  const { shop, who } = await open(t);
  const data = await quarter({ members: shop.table("members"), devices: shop.table("devices") });
  assert.deepEqual([Object.keys(data.loads).length, Object.keys(data.receipts).length], [1800, 90 * 15 + 90 * 13]);
  for (const [table, rows] of Object.entries(data)) for (const [id, row] of Object.entries(rows)) shop.put(table, id, row);
  for (const role of ["owner", "cashier", "deputy", "driver"]) {
    const p = phone(shop, who[role]),
      first = await p.sync();
    assert.equal(first.full, true);
    const idle = await p.sync();
    assert(!idle.full && idle.bytes < 1000, `${role}: nothing new, ${idle.bytes} bytes`);
    const book = Object.values(data.books).filter((b) => b.collector === who.cashier.uid).at(-1).id;
    const last = shop.table("books")[book].last;
    const bill = await shop.post(who.cashier, "sale", {
      customer: "Customer number 7", site: "Lake Road", load: "new-" + role, dueDate: businessDay(), book, automatic: true,
      items: ["Sand", "Cement", "Red bricks"].map((material, i) => ({ load: "new-" + role + (i || ""), material, unit: "unit", quantity: 2000, rate: 100000 })),
      paid: 200000, serial: last + 1, digital: 400000, digitalMode: "UPI", bankRef: "4321876500" + role, digitalSerial: last + 2,
    }, { format: 4 });
    assert.equal(bill.status, 200, bill.body.error);
    const change = await p.sync(),
      total = bill.bytes + change.bytes;
    console.log(`      ${role}: first ${(first.bytes / 1024).toFixed(0)} KB, one bill ${(total / 1024).toFixed(1)} KB, nothing new ${idle.bytes} bytes`);
    assert(total < 20000, `${role}: one bill used ${total} bytes`);
    assert.equal(p.data.loads["new-" + role]?.total, role === "driver" ? undefined : 600000);
  }
});
test("after any mix of entries, each phone has exactly what a new phone would get", async (t) => {
  const { shop, who } = await open(t);
  const run = async (person, type, p, more) => shop.post(who[person], type, p, { format: 4, ...more });
  const must = async (...a) => {
    const r = await run(...a);
    assert.equal(r.status, 200, a[1] + ": " + r.body.error);
    return r.body.id || r.id;
  };
  await must("owner", "material", { material: "Sand", unit: "unit", rate: 100000 });
  await must("owner", "adjust", { material: "Sand", quantity: 9000000, reason: "Count" });
  await must("owner", "vehicle", { vehicle: "Tractor", kind: "Tractor", ownership: "Owned" });
  await must("owner", "worker", { worker: "Loadman", basis: "Day", rate: 80000 });
  const slips = { cashier: 0, driver: 0 };
  for (const p of ["cashier", "driver"]) await must("owner", "book", { book: p[0], collector: who[p].uid, start: 1, end: 500 });
  const phones = Object.fromEntries(Object.entries(who).map(([k, v]) => [k, phone(shop, v)]));
  let seed = 11;
  const random = (n) => {
    let x = (seed = (seed + 0x6d2b79f5) | 0);
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) % n;
  };
  const pick = (list) => list[random(list.length)],
    ids = (t) => Object.keys(shop.table(t)),
    buyer = () => "Buyer " + random(6),
    day = businessDay();
  for (let i = 0; i < 6; i++) await must("owner", "customer", { customer: "Buyer " + i, limit: 9000000, phone: "987650000" + i });
  const ways = {
    sale: () => run("cashier", "sale", { customer: buyer(), site: "Site", load: "L" + random(1e9), dueDate: day, payLater: true, items: Array.from({ length: 1 + random(3) }, () => ({ load: "L" + random(1e9), material: "Sand", unit: "unit", quantity: 1000, rate: 100000 })), ...(random(2) ? { book: "c", digital: 50000, digitalMode: "UPI", bankRef: String(random(9)), digitalSerial: ++slips.cashier } : {}) }),
    receipt: () => run("cashier", "receipt", { customer: buyer(), mode: pick(["Cash", "UPI"]), amount: 1000 * (1 + random(90)), book: "c", serial: ++slips.cashier }),
    collect: () => run("driver", "receipt", { customer: buyer(), mode: "Cash", amount: 1000, book: "d", serial: ++slips.driver }),
    verify: () => run("deputy", "verify", { ref: pick(ids("receipts")), again: true }),
    notReceived: () => run("owner", "notReceived", { ref: Object.values(shop.table("receipts")).find((r) => !r.verified && !r.reversed)?.id || "none" }),
    reverseReceipt: () => run("owner", "reverseReceipt", { ref: pick(ids("receipts")), reason: "x" }),
    cancelBill: () => run("owner", "cancelBill", { ref: pick(ids("loads")), reason: "x" }),
    trip: () => run("cashier", "trip", { ref: "S" + random(1e9), route: "Godown → customer", vehicle: "Tractor", driver: who[pick(["driver", "driver2"])].uid, material: "Sand", quantity: 1000, load: pick(ids("loads")) }),
    deliver: () => run("driver", "deliver", { ref: Object.values(shop.table("trips")).find((x) => x.driver === who.driver.uid && x.status === "Dispatched")?.id || "none", evidence: "Signed" }),
    assignCollector: () => run("owner", "assignCollector", { customer: buyer(), collector: who[pick(["driver", "driver2"])].uid }),
    customer: () => run("owner", "customer", { customer: buyer(), limit: 9000000, collector: who[pick(["driver", "driver2"])].uid }),
    renameCustomer: () => run("owner", "renameCustomer", { customer: buyer(), displayName: "Renamed " + random(1e9) }),
    promise: () => run("cashier", "promise", { customer: buyer(), date: day }),
    wage: () => run("owner", "wage", { worker: "Loadman", kind: "Full", ref: "W" + random(1e9) }),
    payout: () => run("cashier", "payout", { kind: "Wages", subject: "Loadman", amount: 100 }),
    handover: () => run("deputy", "handover", { from: who.driver.uid, amount: 500 }),
    count: () => run("cashier", "count", { amount: 100 }),
    voidSlip: () => run("owner", "voidSlip", { book: "c", serial: ++slips.cashier, reason: "Torn" }),
    policy: () => run("owner", "policy", { scope: "Pilot", stage: "2", printSize: pick(["80 mm", "A5"]), askOwner: !random(4) }),
    staff: () => shop.call(who.owner, "staffAccess", { kind: "member", id: who.driver.uid, role: "driver", name: "Driver " + random(99), active: true }),
    printed: () => run("cashier", "printed", { kind: "bill", ref: pick(ids("loads")) }),
    importCustomers: () => run("owner", "importCustomers", { rows: [{ customer: "New " + random(1e9), phone: "", limit: null, due: 500, dueDate: day, bill: "OLD-" + random(1e9), lang: "Tamil" }] }),
  };
  const worked = new Set(), names = Object.keys(ways);
  for (let i = 0; i < 260; i++) {
    const n = i < names.length ? names[i] : pick(names);
    if ((await ways[n]()).status === 200) worked.add(n);
    // Phones ask at different times, and some stay away for a while.
    for (const [name, p] of Object.entries(phones))
      if (random(name === "deputy" ? 30 : 4) === 0 || i === 259) {
        await p.sync();
        const fresh = phone(shop, who[name]);
        await fresh.sync();
        assert.deepEqual(p.data, fresh.data, `${name} after entry ${i} (${n})`);
        assert.equal(p.stamp, fresh.stamp);
      }
  }
  assert.deepEqual(names.filter((n) => !worked.has(n)), [], "every kind of entry was used");
});
test("a phone gets everything again after a restore, a new role or an app update", async (t) => {
  const { shop, who } = await open(t);
  const p = phone(shop, who.cashier);
  assert.equal((await p.sync()).full, true);
  assert.equal((await p.sync()).full, false);
  // A restored database starts a new count, so an old mark must not be trusted.
  shop.restored();
  assert.equal((await p.sync()).full, true);
  await shop.call(who.owner, "staffAccess", { kind: "member", id: who.cashier.uid, role: "driver", active: true });
  assert.equal((await p.sync()).full, true);
  const good = p.stamp;
  for (const bad of ["", "x", good.replace(/:\d+:/, ":0:"), good.replace(/\d+$/, "999999999"), good + "; drop table", 5, {}]) {
    p.stamp = bad;
    assert.equal((await p.sync()).full, true, JSON.stringify(bad));
  }
});
test("an app from before this change still gets everything in the old form", async (t) => {
  const { shop, who } = await open(t);
  await shop.post(who.owner, "book", { book: "B", collector: who.cashier.uid, start: 1, end: 9 });
  await shop.post(who.owner, "customer", { customer: "Buyer", limit: 0 });
  await shop.post(who.cashier, "receipt", { customer: "Buyer", mode: "Cash", amount: 100, book: "B", serial: 2 });
  const { body } = await shop.call(who.cashier, "workspace", {});
  assert.deepEqual(Object.keys(body), ["actor", "data"]);
  assert.equal(typeof body.data.books.B.used[2], "string");
  // The new form lists the numbers that were skipped, which stays short in a full book.
  const p = phone(shop, who.cashier);
  await p.sync();
  const b = p.data.books.B;
  assert.deepEqual([b.used, b.gaps, slipUsed(b, 1), slipUsed(b, 2), slipUsed(b, 3)], [undefined, [1], false, true, false]);
  assert.deepEqual([slipUsed(body.data.books.B, 1), slipUsed(body.data.books.B, 2)], [false, true]);
  assert.equal(JSON.stringify(p.data.events).includes("fingerprint"), false);
});

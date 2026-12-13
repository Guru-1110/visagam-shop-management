import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getFirestore } from "firebase-admin/firestore";
import { submitEvent, workspace, staffAccess } from "./index.js";
import { allTables, businessDay } from "./ledger.js";
const project = process.env.GCLOUD_PROJECT;
assert(
  project?.startsWith("demo-") && process.env.FIRESTORE_EMULATOR_HOST,
  "Use an isolated demo emulator",
);
const shop = "pilot-" + Date.now(),
  db = getFirestore(),
  ref = db.collection("shops").doc(shop),
  day = businessDay();
await ref.set({});
const pair = [
  ["owner", "owner", "pc"],
  ["driver1", "driver", "phone1"],
  ["driver2", "driver", "phone2"],
];
for (const [uid, role, device] of pair) {
  await ref.collection("members").doc(uid).set({ role, active: true });
  await ref
    .collection("devices")
    .doc(device)
    .set({ uid, active: true, expected: true });
}
const request = (uid, device, data = {}) => ({
  auth: { uid },
  data: { shop, device, ...data },
});
async function post(
  type,
  p,
  uid = "owner",
  device = "pc",
  id = crypto.randomUUID(),
) {
  return submitEvent.run(
    request(uid, device, { event: { shop, uid, device, day, type, id, p } }),
  );
}
await post("customer", { customer: "A", limit: 5000000 });
await post("customer", { customer: "Private", limit: 0 });
for (const [uid] of pair.slice(1)) {
  await post("assignCollector", { customer: "A", collector: uid });
  await post("book", { book: uid, start: 1, end: 90, collector: uid });
}
await post("material", { material: "Sand", unit: "unit", rate: 300000 });
for (const bill of ["B1", "B2", "B3"])
  await post("sale", {
    bill,
    load: bill,
    site: "Site",
    customer: "A",
    material: "Sand",
    unit: "unit",
    rate: 300000,
    quantity: 1000,
    dueDate: day,
  });
const p = {
  customer: "A",
  book: "driver1",
  mode: "Cash",
  serial: 1,
  amount: 400000,
};
const posted = await Promise.all([
  post("receipt", p, "driver1", "phone1", "e1"),
  post(
    "receipt",
    { ...p, book: "driver2", amount: 200000 },
    "driver2",
    "phone2",
    "e2",
  ),
  post("receipt", p, "driver1", "phone1", "e1"),
]);
assert(posted.every((r) => r.status === "posted"));
const loads = await ref.collection("loads").orderBy("bill").get();
assert.deepEqual(
  loads.docs.map((d) => d.get("due")),
  [0, 0, 300000],
);
const visible = await workspace.run(request("driver1", "phone1"));
assert(!visible.data.customers.Private);
assert(visible.data.customers.A);
assert.equal(Object.keys(visible.data.receipts).length, 1);
assert.equal(visible.data.funds.driver1.balance, 400000);
await assert.rejects(post("refund", {}, "driver1", "phone1"), /role/);
const rest =
  "http://" +
  process.env.FIRESTORE_EMULATOR_HOST +
  "/v1/projects/" +
  project +
  "/databases/(default)/documents/shops/" +
  shop +
  "/funds/drawer";
const write = await fetch(rest, {
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ fields: { balance: { integerValue: "10" } } }),
});
assert.equal(write.status, 403);
await staffAccess.run(
  request("owner", "pc", {
    kind: "device",
    id: "phone1",
    uid: "driver1",
    active: false,
  }),
);
await assert.rejects(
  post("receipt", { ...p, serial: 2 }, "driver1", "phone1"),
  /approval/,
);
const temp = await mkdtemp(join(tmpdir(), "visagam-restore-"));
try {
  const rows = {};
  for (const t of [...allTables, "accessHistory"]) {
    const docs = await ref.collection(t).get();
    rows[t] = Object.fromEntries(docs.docs.map((d) => [d.id, d.data()]));
  }
  const file = join(temp, "export.json");
  await writeFile(file, JSON.stringify({ version: 1, shop, rows }));
  execFileSync(
    process.execPath,
    ["functions/admin.mjs", "restore-test", shop + "-restored", file],
    { stdio: "inherit", env: process.env },
  );
} finally {
  await rm(join(temp, "export.json"), { force: true });
  const { rmdir } = await import("node:fs/promises");
  await rmdir(temp);
}
console.log(
  "Concurrent Firestore posting, idempotency, role-filtered views, forbidden writes, revocation and isolated restore passed.",
);

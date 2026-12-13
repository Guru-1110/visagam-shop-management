import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { readFile } from "node:fs/promises";
import { name, allTables } from "./ledger.js";
const [action, shop, uidOrFile, device] = process.argv.slice(2);
const projectId = process.env.GCLOUD_PROJECT;
if (!projectId) throw Error("Set GCLOUD_PROJECT explicitly");
initializeApp({ projectId });
const db = getFirestore(),
  s = db.collection("shops").doc(name(shop));
if (action === "bootstrap") {
  const uid = name(uidOrFile);
  name(device);
  await db.runTransaction(async (t) => {
    const owners = await t.get(
      s.collection("members").where("role", "==", "owner"),
    );
    if (!owners.empty) throw Error("Owner already bootstrapped");
    t.set(s, { createdAt: Date.now() });
    t.create(s.collection("members").doc(uid), {
      id: uid,
      role: "owner",
      active: true,
    });
    t.create(s.collection("devices").doc(device), {
      id: device,
      uid,
      active: true,
      expected: true,
    });
    t.create(s.collection("settings").doc("shop"), { scope: "Pilot" });
  });
} else if (action === "restore-test") {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId.startsWith("demo-"))
    throw Error("Restore test requires an isolated demo emulator");
  const backup = JSON.parse(await readFile(uidOrFile, "utf8"));
  if (backup.version !== 1) throw Error("Unknown backup format");
  const ref = await s.listCollections();
  if (ref.length) throw Error("Choose an empty restore shop");
  for (const table of [...allTables, "accessHistory"]) {
    for (const [id, row] of Object.entries(backup.rows[table] || {})) {
      await s.collection(table).doc(id).create(row);
    }
    const restored = await s.collection(table).get();
    if (restored.size !== Object.keys(backup.rows[table] || {}).length)
      throw Error("Restore count mismatch: " + table);
    const { isDeepStrictEqual } = await import("node:util");
    for (const d of restored.docs)
      if (!isDeepStrictEqual(d.data(), backup.rows[table][d.id]))
        throw Error("Restore content mismatch: " + d.ref.path);
  }
  console.log("Verified restored documents and balances in", shop);
} else throw Error("Use bootstrap SHOP UID DEVICE or restore-test SHOP FILE");

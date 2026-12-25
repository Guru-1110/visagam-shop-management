// The owner's encrypted backup can be opened again, and only with the right password.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { encryptLedger, openLedger } from "../src/backup.js";
import { openBackup } from "../scripts/backup-file.mjs";
import { totalsOf } from "../scripts/restore-backup.mjs";
import { fakeSupabase } from "./support/fake-supabase.mjs";
const password = "correct horse battery";

test("a backup made in the app opens with the password, and a wrong password or a changed file does not", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "visagam-backup-"));
  t.after(() => rm(folder, { recursive: true }));
  const shop = await fakeSupabase();
  t.after(shop.close);
  const owner = shop.addUser("owner@example.test", { role: "owner" }),
    cashier = shop.addUser("cashier@example.test", { role: "cashier" });
  shop.put("settings", "shop", { scope: "Pilot", stage: "2" });
  await shop.post(owner, "importCustomers", { rows: [{ customer: "முருகன்", phone: "9876500001", limit: null, due: 1234550, dueDate: "2026-11-05", bill: "OLD-1", lang: "Tamil" }] });
  assert.equal((await shop.call(cashier, "backup")).status, 403, "only the owner gets a backup");
  const { body: records } = await shop.call(owner, "backup");
  assert(records.some((r) => r.category === "evidence") && records.some((r) => r.category === "refs"), "it has every table");
  assert.equal(shop.table("settings").backupDownload.by, owner.uid, "the date of the last download is kept");
  const file = join(folder, "b.json"), key = join(folder, "p.txt"), save = (v) => writeFile(file, JSON.stringify(v));
  const sealed = await encryptLedger(records, password);
  assert(!JSON.stringify(sealed).includes("9876500001"));
  assert.deepEqual(await openLedger(sealed, password), records);
  await save(sealed);
  await writeFile(key, password + "\r\n");
  assert.deepEqual(await openBackup(file, key), records);
  assert.deepEqual([totalsOf(records).Customers, totalsOf(records)["Customers still owe"]], [1, 1234550]);
  // The command shows the totals and no names.
  const { stdout } = await promisify(execFile)(process.execPath, ["scripts/restore-backup.mjs", file, key], { env: { ...process.env, VISAGAM_DB: "" } });
  assert.match(stdout, /Customers still owe: +₹12,345\.50/);
  assert(!/முருகன்|9876500001/.test(stdout) && /Nothing was restored/.test(stdout));
  await writeFile(key, "wrong password here");
  await assert.rejects(openBackup(file, key), /password is wrong/);
  await assert.rejects(openLedger(sealed, "wrong password here"));
  await writeFile(key, password);
  await save({ ...sealed, ciphertext: "AAAA" + sealed.ciphertext.slice(4) });
  await assert.rejects(openBackup(file, key), /damaged/);
  await writeFile(file, "half a fi");
  await assert.rejects(openBackup(file, key), /damaged/);
});

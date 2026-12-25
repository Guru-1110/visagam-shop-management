// Puts an encrypted backup into an EMPTY database, and checks every row and every total.
// It never changes a database that already has shop records.
//
//   node scripts/restore-backup.mjs BACKUP.encrypted.json PASSWORD.txt
//
// Without VISAGAM_DB it only opens the backup and shows its totals. With VISAGAM_DB (the
// connection string of the empty database) it restores. DEPLOY.md has the steps.
import { pathToFileURL } from "node:url";
import { emptyData } from "../functions/ledger.js";
import { openBackup } from "./backup-file.mjs";

const add = (rows, field) => Object.values(rows || {}).reduce((n, x) => n + (x[field] || 0), 0);
// The numbers that must be the same before and after. Money is in paise.
export function totalsOf(records) {
  const data = emptyData();
  for (const r of records) (data[r.category] ||= {})[r.id] = r.body;
  const verified = Object.values(data.receipts).filter((r) => r.verified && !r.reversed);
  return {
    "All records": records.length,
    Customers: Object.keys(data.customers).length,
    Bills: new Set(Object.values(data.loads).map((l) => l.bill + "|" + l.customer)).size,
    "Total of all bills": add(data.loads, "total"),
    "Customers still owe": add(data.loads, "due"),
    Payments: Object.keys(data.receipts).length,
    "Payments received and verified": add(verified, "amount"),
    "Advance money of customers": add(verified, "available"),
    "Cash in the drawer and with staff": add(data.funds, "balance"),
    "Owed to workers": add(data.workers, "due"),
    "Owed to suppliers": add(data.suppliers, "due"),
    "Entries in the audit log": Object.keys(data.events).length,
  };
}
const money = /Total|owe|Owe|received|Advance|Cash/;
export const showTotals = (totals) =>
  Object.entries(totals)
    .map(([k, v]) => `  ${(k + ":").padEnd(36)}${money.test(k) ? "₹" + (v / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 }) : v.toLocaleString("en-IN")}`)
    .join("\n");
// The database keeps the fields of a row in its own order, so they are sorted to compare.
const sorted = (v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]))
    : Array.isArray(v)
      ? v.map(sorted)
      : v;
const asText = (records) =>
  records.map((r) => JSON.stringify([r.shop, r.category, r.id, sorted(r.body)])).sort();

// Everything happens in one step: when anything is wrong, the database stays empty.
export async function restore(records, sql) {
  return sql.begin(async (tx) => {
    const [ready] = await tx`select to_regclass('visagam.records') as records, to_regclass('visagam.epoch') as epoch`;
    if (!ready.records || !ready.epoch)
      throw Error("This database is not ready. Run the three SQL files in supabase/migrations first");
    await tx`lock table visagam.records in access exclusive mode`;
    const [{ n }] = await tx`select count(*)::int as n from visagam.records`;
    if (n) throw Error(`This database already has ${n} shop records. A backup is only restored into an empty database`);
    for (let i = 0; i < records.length; i += 1000)
      await tx`insert into visagam.records (shop, category, id, body)
        select x.shop, x.category, x.id, x.body
        from jsonb_to_recordset(${tx.json(records.slice(i, i + 1000))}::jsonb) as x(shop text, category text, id text, body jsonb)`;
    // A new name for the database, so every phone asks for everything again.
    await tx`update visagam.epoch set id = gen_random_uuid()`;
    const saved = await tx`select shop, category, id, body from visagam.records`,
      before = asText(records),
      after = asText(saved);
    if (before.length !== after.length || before.some((x, i) => x !== after[i]))
      throw Error("A record is different after the restore. Nothing was saved");
    const totals = totalsOf(saved);
    if (JSON.stringify(totals) !== JSON.stringify(totalsOf(records)))
      throw Error("A total is different after the restore. Nothing was saved");
    return totals;
  });
}
async function main() {
  const [backupPath, passwordPath] = process.argv.slice(2);
  if (!passwordPath) throw Error("Usage: node scripts/restore-backup.mjs BACKUP.encrypted.json PASSWORD.txt");
  const records = await openBackup(backupPath, passwordPath);
  console.log("The backup opens. Its totals:\n" + showTotals(totalsOf(records)));
  if (!process.env.VISAGAM_DB)
    return console.log("\nNothing was restored. To restore, set VISAGAM_DB to the connection string of an empty database.");
  const { default: postgres } = await import("postgres").catch(() => {
    throw Error("Run this first: npm install --no-save postgres@3.4.7");
  });
  const here = ["127.0.0.1", "localhost"].includes(new URL(process.env.VISAGAM_DB).hostname),
    sql = postgres(process.env.VISAGAM_DB, { max: 1, prepare: false, onnotice: () => {}, ssl: here ? false : "require" });
  try {
    const totals = await restore(records, sql);
    console.log("\nRestored. Every record was read back and is the same. Totals in the database:\n" + showTotals(totals));
  } finally {
    await sql.end();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href)
  main().catch((e) => {
    console.error("\nSTOPPED: " + e.message);
    process.exitCode = 1;
  });

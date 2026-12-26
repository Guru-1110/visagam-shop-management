// Checks the real server function and the real SQL files on a real PostgreSQL on this computer.
// See tests/support/postgres.mjs for what it needs. It never contacts the live database.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { businessDay, roles } from "../functions/ledger.js";
import { encryptLedger } from "../src/backup.js";
import { mergeView } from "../src/sync.js";
import { close, database, realShop, version } from "../tests/support/postgres.mjs";
import { quarter } from "../tests/support/quarter.mjs";
import { runAll } from "../tests/support/site.mjs";

const today = businessDay();
const all = (n, make) => Promise.all(Array.from({ length: n }, (_, i) => make(i)));
async function yard(options) {
  const s = await realShop(options),
    { owner, cashier, cashier2, driver } = s.who;
  await s.must(owner, "material", { material: "Sand", unit: "unit", rate: 100000 });
  await s.must(owner, "adjust", { material: "Sand", quantity: 900000, reason: "Count" });
  await s.must(owner, "vehicle", { vehicle: "Tractor", kind: "Tractor", ownership: "Owned" });
  await s.must(owner, "customer", { customer: "Regular", limit: 0, phone: "9876500000" });
  for (const [book, p] of Object.entries({ A: cashier, B: cashier2, D: driver }))
    await s.must(owner, "book", { book, collector: p.uid, start: 1, end: 500 });
  const sale = (load, more) => ({
    customer: "Regular", site: "Site", load, dueDate: today, material: "Sand", unit: "unit", quantity: 1000, rate: 100000, payLater: true, ...more,
  });
  return { ...s, sale };
}
const checks = {
  "the three SQL files run twice without harm, and nobody reads the tables from outside": async () => {
    const base = await database({ files: ["001_shop", "002_daily_snapshots"] }),
      { sql, migrate } = base;
    // Records from before the third file.
    await sql`insert into visagam.records values ('visagam', 'customers', 'Old', '{"id":"Old","name":"Old","limit":5}')`;
    await migrate("003_small_syncs");
    const before = await sql`select id, body, rev from visagam.records`;
    const [{ id: epoch }] = await sql`select id from visagam.epoch`;
    for (const file of ["001_shop", "002_daily_snapshots", "003_small_syncs"]) await migrate(file);
    const after = await sql`select id, body from visagam.records where category <> 'settings'`;
    assert.deepEqual(after.map((r) => [r.id, r.body]), before.map((r) => [r.id, r.body]));
    assert.equal((await sql`select id from visagam.epoch`)[0].id, epoch);
    assert.deepEqual((await sql`select name, schedule from cron.job`).map((x) => ({ ...x })), [{ name: "visagam-daily-snapshot", schedule: "55 17 * * *" }]);
    for (const role of ["anon", "authenticated"])
      for (const table of ["records", "daily_snapshots", "epoch"])
        for (const work of [`select * from visagam.${table}`, `delete from visagam.${table}`, "select visagam.snapshot_ledger()"])
          await assert.rejects(
            sql.begin(async (tx) => {
              await tx.unsafe("set local role " + role);
              await tx.unsafe(work);
            }),
            /permission denied/,
            role + ": " + work,
          );
  },
  "the same entry sent 50 times at once is saved once": async () => {
    const s = await yard(),
      { cashier } = s.who;
    const event = s.event(cashier, "sale", s.sale("L1", { paid: 40000, book: "A", serial: 1 }));
    const answers = await all(50, () => s.call(cashier, "submitEvent", { event }));
    assert.deepEqual([...new Set(answers.map((a) => a.status + a.body.status))], ["200posted"]);
    const [loads, receipts, events, funds] = await Promise.all(["loads", "receipts", "events", "funds"].map(s.table));
    assert.deepEqual([Object.keys(loads), Object.keys(receipts).length, funds.drawer.balance, loads.L1.due], [["L1"], 1, 40000, 60000]);
    assert.equal(Object.values(events).filter((e) => e.type === "sale").length, 1);
    // The same number with other words is another entry, so it is refused.
    const other = await s.call(cashier, "submitEvent", { event: { ...event, p: { ...event.p, paid: 50000 } } });
    assert.equal(other.status, 422);
  },
  "two phones save 60 bills at the same time: every bill has its own number and no money is lost": async () => {
    const s = await yard(),
      { cashier, cashier2, owner } = s.who;
    const answers = await Promise.all([
      ...Array.from({ length: 30 }, (_, i) => s.post(cashier, "sale", s.sale("A" + i, { paid: 10000 + i, book: "A", serial: i + 1 }))),
      ...Array.from({ length: 30 }, (_, i) => s.post(cashier2, "sale", s.sale("B" + i, { paid: 20000 + i, book: "B", serial: i + 1 }))),
      // Meanwhile the owner gives the same customer a new limit and the day's copy is made.
      s.post(owner, "customer", { customer: "Regular", limit: 700, phone: "9876500000" }),
      s.sql`select visagam.snapshot_ledger()`.then(() => ({ status: 200, body: { status: "posted" } })),
    ]);
    assert.deepEqual([...new Set(answers.map((a) => a.status + a.body.status))], ["200posted"]);
    const loads = Object.values(await s.table("loads")),
      numbers = loads.map((l) => l.bill).sort();
    assert.deepEqual(numbers, Array.from({ length: 60 }, (_, i) => "VB-" + String(i + 1).padStart(6, "0")), "no gap and no repeat");
    const paid = Array.from({ length: 30 }, (_, i) => 30000 + 2 * i).reduce((a, b) => a + b, 0);
    assert.equal((await s.table("funds")).drawer.balance, paid);
    assert.equal(loads.reduce((n, l) => n + l.due, 0), 60 * 100000 - paid);
    assert.equal((await s.table("customers")).Regular.limit, 700);
    const books = await s.table("books");
    assert.deepEqual([books.A.last, books.B.last], [30, 30]);
    // Two phones cannot use one receipt number, or verify one payment twice.
    const clash = await Promise.all([1, 2].map((n) => s.post(cashier, "receipt", { customer: "Regular", mode: "UPI", amount: 5000 * n, book: "A", serial: 31 })));
    assert.deepEqual(clash.map((a) => a.body.status).sort(), ["posted", "review"]);
    const upi = clash.find((a) => a.body.status === "posted").id;
    const both = await Promise.all([s.post(owner, "verify", { ref: upi }), s.post(s.who.deputy, "notReceived", { ref: upi })]);
    assert.deepEqual(both.map((a) => a.status).sort(), [200, 422], "one decision wins");
  },
  "a lost connection in the middle of saving leaves nothing half done, and the same entry posts later": async () => {
    const s = await yard({ copies: 1 }),
      { owner, cashier } = s.who;
    const rows = Array.from({ length: 500 }, (_, i) => ({ customer: "C" + i, phone: "", limit: null, due: 100 + i, dueDate: today, bill: "OLD-" + i, lang: "Tamil" }));
    const event = s.event(owner, "importCustomers", { rows });
    // Hold the shop's turn, let the request wait for it, then cut its connection.
    let cut;
    await s.sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended('visagam', 0))`;
      cut = s.call(owner, "submitEvent", { event });
      for (let i = 0; i < 100; i++) {
        // Only in this check's own database: the others run at the same time on the same server.
        const waiting = await tx`select pid from pg_locks where locktype = 'advisory' and not granted
          and database = (select oid from pg_database where datname = current_database())`;
        if (waiting.length) {
          await tx`select pg_terminate_backend(${waiting[0].pid})`;
          break;
        }
        await new Promise((ok) => setTimeout(ok, 20));
      }
    });
    assert.equal((await cut).status, 503, "the phone keeps the entry and tries again");
    assert.equal(Object.keys(await s.table("customers")).length, 1);
    const started = Date.now(),
      again = await s.call(owner, "submitEvent", { event });
    assert.deepEqual([again.status, again.body.status], [200, "posted"], again.body.error);
    console.log(`      500 customers imported in ${Date.now() - started} ms`);
    assert.equal(Object.keys(await s.table("customers")).length, 501);
    // One wrong row: not one of the others is saved.
    const wrong = await s.post(owner, "importCustomers", { rows: [...rows.slice(0, 20).map((r, i) => ({ ...r, customer: "N" + i, bill: "N" + i })), { ...rows[0], bill: "N99" }] });
    assert.deepEqual([wrong.status, wrong.body.error], [422, "Row 21: This customer is already saved"]);
    assert.equal(Object.keys(await s.table("customers")).length, 501);
    assert.equal((await s.post(cashier, "sale", s.sale("L1"))).status, 200);
  },
  "a cashier cannot change owner settings even by posting a valid request directly": async () => {
    const s = await realShop();
    const settings = { scope: "Pilot", stage: "2", newLimit: 250000, payDays: 10, askOwner: true, holdDelivery: false };
    const before = await s.table("settings");
    const result = await s.post(s.who.cashier, "policy", settings);
    assert.deepEqual([result.status, result.body.error], [422, "This action requires another role"]);
    assert.deepEqual(await s.table("settings"), before);
    await s.must(s.who.owner, "policy", settings);
    const saved = (await s.table("settings")).shop;
    for (const [key, value] of Object.entries(settings)) assert.equal(saved[key], value, key);
  },
  "every role can do only its own work, on the server": async () => {
    const s = await yard();
    for (const [type, allowed] of Object.entries(roles)) {
      if (type === "messageRetry") continue; // There is no SMS on this server.
      const answers = await Promise.all(["owner", "deputy", "cashier", "driver"].map(async (role) => [role, await s.post(s.who[role], type, {})]));
      for (const [role, r] of answers) {
        const refused = r.body.error === "This action requires another role";
        assert.equal(refused, !allowed.includes(role), `${role} ${type}: ${JSON.stringify(r.body)}`);
      }
    }
    // Nothing above was filled in, so nothing was saved.
    assert.equal(Object.keys(await s.table("loads")).length, 0);
    const { owner, deputy, cashier, cashier2, driver } = s.who;
    for (const p of [deputy, cashier, driver]) {
      assert.equal((await s.call(p, "backup")).status, 403);
      assert.equal((await s.call(p, "staffAccess", { kind: "member", id: p.uid, role: "owner", active: true })).status, 403);
    }
    // Nobody can use another person's phone, name or shop, or skip the sign-in.
    assert.equal((await s.call({ ...cashier, device: cashier2.device }, "workspace")).status, 403);
    assert.equal((await s.call(cashier, "workspace", { shop: "another" })).status, 403);
    assert.equal((await s.call({ uid: "", device: cashier.device }, "workspace")).status, 401);
    assert.equal((await s.call(cashier, "submitEvent", { event: s.event(owner, "customer", { customer: "x", limit: 1 }) })).status, 422);
    assert.equal((await s.call(cashier, "dropTables")).status, 403);
    // A blocked person is out at once.
    assert.equal((await s.call(owner, "staffAccess", { kind: "member", id: cashier.uid, role: "cashier", active: false })).status, 200);
    assert.equal((await s.call(cashier, "workspace")).status, 403);
    // What each role is sent.
    await s.must(owner, "worker", { worker: "Loadman", basis: "Day", rate: 80000 });
    const view = async (p) => (await s.call(p, "workspace", { stamp: null })).body.data;
    const [d, c, r] = await Promise.all([deputy, cashier2, driver].map(view));
    for (const seen of [d, c, r]) assert(!JSON.stringify(seen).includes("9876500000"), "only the owner sees phone numbers");
    assert.deepEqual([d.workers, c.workers, r.workers], [{}, { Loadman: { id: "Loadman" } }, {}]);
    assert.deepEqual([Object.keys(r.members), Object.keys(r.loads), Object.keys(r.customers)], [[driver.uid], [], []]);
  },
  "a backup goes into an empty database with the same totals, and never over existing records": async () => {
    const s = await yard(),
      { owner, cashier } = s.who;
    await s.must(owner, "importCustomers", { rows: [{ customer: "முருகன்", phone: "", limit: null, due: 1234550, dueDate: today, bill: "OLD-1", lang: "Tamil" }] });
    await s.must(cashier, "sale", s.sale("L1", { paid: 40000, book: "A", serial: 1 }));
    await s.must(cashier, "receipt", { customer: "Regular", mode: "UPI", amount: 5000, book: "A", serial: 2 });
    await s.must(cashier, "receipt", { customer: "Regular", mode: "Cash", amount: 5055, book: "A", serial: 3 }, {
      attachment: { filename: "slip.png", mime: "image/png", base64: "AAAA" },
    });
    const { body: records } = await s.call(owner, "backup");
    const folder = await mkdtemp(join(tmpdir(), "visagam-restore-"));
    try {
      const file = join(folder, "b.json"), key = join(folder, "p.txt");
      await writeFile(file, JSON.stringify(await encryptLedger(records, "correct horse battery")));
      await writeFile(key, "correct horse battery");
      const restore = (url) =>
        new Promise((ok) =>
          execFile(process.execPath, ["scripts/restore-backup.mjs", file, key], { env: { ...process.env, VISAGAM_DB: url } }, (e, out, err) => ok({ code: e?.code || 0, out, err })),
        );
      const empty = await database(),
        [{ id: epoch }] = await empty.sql`select id from visagam.epoch`,
        done = await restore(empty.url);
      assert.equal(done.code, 0, done.err);
      const [before, after] = done.out.split("Totals in the database:"),
        lines = (text) => text.match(/^ {2}.*$/gm);
      assert.deepEqual(lines(after), lines(before), "every total is the same");
      assert.match(after, /Customers still owe: +₹12,894\.95/);
      const rows = (sql) => sql`select category, id, body from visagam.records order by category collate "C", id collate "C"`;
      assert.deepEqual((await rows(empty.sql)).map((r) => ({ ...r })), records.map(({ category, id, body }) => ({ category, id, body })).sort((a, b) => (a.category + "\u0000" + a.id < b.category + "\u0000" + b.id ? -1 : 1)));
      assert.notEqual((await empty.sql`select id from visagam.epoch`)[0].id, epoch, "phones ask for everything again");
      // The restored shop works: the next bill gets the next number, on the same sign-ins.
      const back = await realShop({ base: { sql: empty.sql, url: empty.url }, copies: 1 }).catch((e) => assert.fail(e));
      const next = await back.call(cashier, "submitEvent", { event: back.event(cashier, "sale", s.sale("L2")) });
      assert.equal(next.body.status, "posted", JSON.stringify(next.body));
      assert.equal((await back.table("loads")).L2.bill, "VB-000002");
      for (const target of [empty.url, s.url]) {
        const refused = await restore(target);
        assert.equal(refused.code, 1);
        assert.match(refused.err, /already has \d+ shop records/);
      }
      const bare = await database({ files: [] });
      assert.match((await restore(bare.url)).err, /not ready/);
      // The nightly copy inside the database holds the same records.
      await s.sql`select visagam.snapshot_ledger()`;
      const [{ n, mark }] = await s.sql`select jsonb_array_length(records) as n, records->0 ? 'rev' as mark from visagam.daily_snapshots`;
      const [{ now }] = await s.sql`select count(*)::int as now from visagam.records where id <> 'backup' or category <> 'settings'`;
      assert.deepEqual([n, mark], [now, false]);
    } finally {
      await rm(folder, { recursive: true });
    }
  },
  "first setup: the owner gets in, and a clean start removes the test bills only after a backup": async () => {
    const sqlFile = (name) => readFile(new URL(`../supabase/setup/${name}.sql`, import.meta.url), "utf8");
    // The file for the first owner, on an empty shop. A second time changes nothing.
    const empty = await database(),
      owner = { uid: "9d1f2f8e-0000-4000-8000-000000000001", device: "9d1f2f8e-0000-4000-8000-000000000002" },
      first = (await sqlFile("first-owner")).replaceAll("OWNER_USER_ID", owner.uid).replaceAll("COUNTER_DEVICE_ID", owner.device);
    await empty.sql.unsafe(first);
    await assert.rejects(empty.sql.unsafe(first), /duplicate key/);
    const fresh = await realShop({ base: empty, copies: 1 }),
      seen = await fresh.call(owner, "workspace", { stamp: null });
    assert.deepEqual([seen.status, seen.body.actor?.role, seen.body.data?.members[owner.uid]?.name], [200, "owner", "Owner"]);

    // A backup in a new project has the old sign-ins, so the owner gets in with the new one. Nothing else changes.
    const moved = await database();
    await moved.sql`insert into visagam.records values ('visagam', 'settings', 'shop', '{"id":"shop","scope":"Whole shop","stage":"2"}'), ('visagam', 'members', 'old', '{"id":"old","role":"owner","active":true}')`;
    await moved.sql.unsafe(first);
    const [{ body: kept }] = await moved.sql`select body from visagam.records where category = 'settings'`;
    assert.equal(kept.stage, "2");

    const s = await yard({ copies: 1 }),
      { cashier } = s.who,
      clean = await sqlFile("start-clean");
    await s.must(cashier, "sale", s.sale("TEST-1"));
    const before = (await s.call(cashier, "workspace", { stamp: null })).body;
    await assert.rejects(s.sql.unsafe(clean), /First download an encrypted backup/);
    assert.equal(Object.keys(await s.table("loads")).length, 1);
    assert.equal((await s.call(s.who.owner, "backup")).status, 200);
    await s.sql.unsafe(clean);
    const left = await s.sql`select distinct category from visagam.records order by category`;
    assert.deepEqual(left.map((x) => x.category), ["devices", "members", "settings"]);
    // The same people work on, their phones forget the test bills, and numbers start again.
    const after = mergeView(before, (await s.call(cashier, "workspace", { stamp: before.stamp })).body);
    assert.deepEqual([Object.keys(after.data.loads), after.data.settings.shop.stage], [[], "2"]);
    await s.must(s.who.owner, "material", { material: "Sand", unit: "unit", rate: 100000 });
    await s.must(s.who.owner, "customer", { customer: "Regular", limit: 0, phone: "9876500000" });
    await s.must(cashier, "sale", s.sale("REAL-1"));
    assert.equal((await s.table("loads"))["REAL-1"].bill, "VB-000001");
  },
  "a 90-day ledger: saving and syncing stay quick and small": async () => {
    const s = await realShop({ copies: 2 }),
      data = await quarter({ members: await s.table("members"), devices: await s.table("devices") });
    const rows = Object.entries(data).flatMap(([t, x]) => Object.entries(x).map(([id, body]) => [t, id, body]));
    for (let i = 0; i < rows.length; i += 2000) await s.put(rows.slice(i, i + 2000));
    await s.sql`analyze visagam.records`;
    const { owner, cashier, driver } = s.who,
      saved = {};
    for (const [name, p] of Object.entries({ owner, cashier, driver })) {
      const { body } = await s.call(p, "workspace", { stamp: null });
      saved[name] = mergeView({}, body);
    }
    const book = Object.values(data.books).filter((b) => b.collector === cashier.uid).at(-1);
    const times = [];
    for (let i = 0; i < 12; i++) {
      const started = Date.now();
      const r = await s.post(cashier, "sale", {
        customer: "Customer number " + i, site: "Site", load: "new" + i, dueDate: today, material: "Sand", unit: "unit", quantity: 1000, rate: 100000,
        payLater: true, paid: 10000, book: book.id, serial: book.last + 1 + i,
      });
      assert.equal(r.body.status, "posted", JSON.stringify(r.body));
      times.push(Date.now() - started);
      if (i === 0) {
        const answer = await s.call(owner, "workspace", { stamp: saved.owner.stamp });
        assert(answer.body.changes && answer.bytes < 20000, answer.bytes + " bytes");
        console.log(`      ${rows.length} records: one bill sends the owner ${answer.bytes} bytes`);
      }
    }
    for (const [name, p] of Object.entries({ owner, cashier, driver })) {
      const took = [];
      let body;
      // The fastest of three, because other work on this computer only adds time.
      for (let i = 0; i < 3; i++) {
        const started = Date.now();
        ({ body } = await s.call(p, "workspace", { stamp: saved[name].stamp }));
        took.push(Date.now() - started);
      }
      const fresh = (await s.call(p, "workspace", { stamp: null })).body;
      assert.deepEqual(mergeView(saved[name], body), fresh, name + " has the same as a new phone");
      console.log(`      ${name}: a sync after 12 bills took ${took.join(", ")} ms`);
      assert(Math.min(...took) < 500, `${name}: a sync took ${took.join(", ")} ms`);
    }
    times.sort((a, b) => a - b);
    console.log(`      saving a bill: usually ${times[6]} ms, slowest ${times[11]} ms`);
    assert(times[6] < 1000);
  },
};
console.log(version.split(",")[0] + ", on this computer only");
await runAll(checks, close);

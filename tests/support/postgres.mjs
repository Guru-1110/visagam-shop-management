// A real PostgreSQL for the server checks, always on this computer and never the live one.
// PG_BIN:          the "bin" folder of PostgreSQL. A new empty server is started and removed.
// VISAGAM_TEST_DB: or the address of a test server that is already running here (used on GitHub).
import { execFile, fork } from "node:child_process";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { businessDay } from "../../functions/ledger.js";
const { default: postgres } = await import("postgres").catch(() => {
  throw Error("Run this first: npm install --no-save postgres@3.4.7");
});
const exec = promisify(execFile),
  tool = (name) => join(process.env.PG_BIN, name + (process.platform === "win32" ? ".exe" : ""));
export const migrations = ["001_shop", "002_daily_snapshots", "003_small_syncs"];
const freePort = () =>
  new Promise((ok) => {
    const s = createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
async function startServer() {
  if (process.env.VISAGAM_TEST_DB) {
    const url = new URL(process.env.VISAGAM_TEST_DB);
    if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw Error("VISAGAM_TEST_DB must be on this computer");
    return { url, stop: async () => {} };
  }
  if (!process.env.PG_BIN) throw Error("Set PG_BIN to the bin folder of PostgreSQL 17, or VISAGAM_TEST_DB to a test server on this computer");
  const root = await mkdtemp(join(tmpdir(), "visagam-pg-")),
    data = join(root, "data"),
    port = await freePort();
  await exec(tool("initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C", "--no-sync"]);
  // No fsync: these files are thrown away. Everything else is the normal server.
  const options = `-p ${port} -c listen_addresses=127.0.0.1 -c fsync=off -c max_connections=100 -c unix_socket_directories=`;
  await new Promise((ok, no) => {
    const p = execFile(tool("pg_ctl"), ["start", "-w", "-D", data, "-l", join(root, "log.txt"), "-o", options], { stdio: "ignore" });
    p.on("exit", (code) => (code ? no(Error("PostgreSQL did not start")) : ok()));
  });
  return {
    url: new URL(`postgres://postgres@127.0.0.1:${port}/postgres`),
    stop: async () => {
      await exec(tool("pg_ctl"), ["stop", "-D", data, "-m", "immediate"]).catch(() => {});
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    },
  };
}
const server = await startServer(),
  open = (url, more) => postgres(String(url), { prepare: false, onnotice: () => {}, ...more }),
  root = open(server.url, { max: 1 }),
  closing = [];
export const [{ version }] = await root`select version()`;
// The names Supabase uses. Its "postgres" is not a superuser either, so the SQL files are
// proven not to need more than they get there.
for (const role of ["anon nologin", "authenticated nologin", "shop_admin login createrole bypassrls password 'local-only'"])
  await root.unsafe(`create role ${role}`).catch((e) => {
    if (e.code !== "42710") throw e;
  });
// Lets a check look at the tables as someone from outside.
await root.unsafe("grant anon, authenticated to shop_admin");
// Supabase has the pg_cron extension. Here a stand-in notes the timetable, and the job itself
// is run by the check.
const cron = `create schema cron;
  create table cron.job (name text primary key, schedule text, command text);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as
    $$ insert into cron.job values (job_name, schedule, command) on conflict (name) do update set command = excluded.command returning 1::bigint $$;
  grant usage on schema cron to shop_admin; grant all on cron.job to shop_admin;`;
export async function database({ files = migrations } = {}) {
  const name = "visagam_" + randomUUID().replaceAll("-", ""),
    url = new URL(server.url);
  await root.unsafe(`create database ${name} owner shop_admin`);
  url.pathname = "/" + name;
  const admin = open(url, { max: 1 });
  await admin.unsafe(cron);
  await admin.end();
  Object.assign(url, { username: "shop_admin", password: "local-only" });
  const sql = open(url, { max: 4 }),
    migrate = async (file) => {
      const text = await readFile(new URL(`../../supabase/migrations/${file}.sql`, import.meta.url), "utf8");
      await sql.unsafe(text.replace("create extension if not exists pg_cron;", ""));
    };
  for (const file of files) await migrate(file);
  closing.push(async () => {
    await sql.end({ timeout: 1 });
    await root.unsafe(`drop database ${name} with (force)`);
  });
  return { url: String(url), sql, migrate };
}
// Stands in for Supabase Auth: the token is the user's own ID.
const auth = createServer((req, res) => {
  const [, id] = /^Bearer (.+)$/.exec(req.headers.authorization || "") || [];
  res.writeHead(id ? 200 : 401, { "content-type": "application/json" }).end(JSON.stringify({ id }));
});
auth.keepAliveTimeout = 120000;
await new Promise((ok) => auth.listen(0, "127.0.0.1", ok));

// A shop with its people, served by several copies of the server function.
export async function realShop({ copies = 3, base } = {}) {
  base ||= await database();
  const { sql, url } = base,
    ports = await Promise.all(
      Array.from({ length: copies }, () =>
        new Promise((ok, no) => {
          const child = fork(new URL("./edge-instance.mjs", import.meta.url), {
            env: { ...process.env, SUPABASE_DB_URL: url, SUPABASE_ANON_KEY: "local", SUPABASE_URL: "http://127.0.0.1:" + auth.address().port },
            stdio: ["ignore", "ignore", "inherit", "ipc"],
          });
          child.once("message", ok);
          let done = false;
          child.once("exit", (code, signal) => {
            if (!done) console.log(`      a server copy stopped by itself: ${signal || code}`);
            no(Error("A server copy stopped"));
          });
          closing.unshift(async () => {
            done = true;
            if (child.connected) child.disconnect();
          });
        }),
      ),
    );
  const put = (rows) =>
    sql`insert into visagam.records (shop, category, id, body) select 'visagam', x.t, x.id, x.body
      from jsonb_to_recordset(${sql.json(rows.map(([t, id, body]) => ({ t, id, body: { ...body, id } })))}::jsonb) as x(t text, id text, body jsonb)
      on conflict (shop, category, id) do update set body = excluded.body`;
  const who = {};
  for (const role of ["owner", "deputy", "cashier", "cashier2", "driver"]) who[role] = { uid: randomUUID(), device: randomUUID(), role: role.replace("2", "") };
  await put([
    ...Object.entries(who).flatMap(([name, w]) => [
      ["members", w.uid, { role: w.role, active: true, name }],
      ["devices", w.device, { uid: w.uid, active: true, expected: true }],
    ]),
    ["settings", "shop", { scope: "Pilot", stage: "2" }],
  ]);
  let turn = 0;
  const call = async (person, method, payload = {}, { copy } = {}) => {
    const answer = await fetch("http://127.0.0.1:" + ports[(copy ?? turn++) % copies], {
        method: "POST",
        headers: { Authorization: "Bearer " + person.uid },
        body: JSON.stringify({ method, payload: { shop: "visagam", device: person.device, ...payload } }),
      }),
      text = await answer.text();
    return { status: answer.status, body: JSON.parse(text), bytes: Buffer.byteLength(text) };
  };
  const event = (person, type, p, more) => ({
    id: randomUUID(), type, p, day: businessDay(), shop: "visagam", uid: person.uid, device: person.device, offline: false, format: 4, created: Date.now(), ...more,
  });
  const post = async (person, type, p = {}, more) => {
    const e = event(person, type, p, more);
    return { ...(await call(person, "submitEvent", { event: e })), id: e.id };
  };
  return {
    ...base, who, call, put, post, event,
    must: async (...a) => {
      const r = await post(...a);
      if (r.status !== 200 || r.body.status !== "posted") throw Error(a[1] + ": " + JSON.stringify(r.body));
      return r;
    },
    table: async (t) =>
      Object.fromEntries((await sql`select id, body from visagam.records where shop = 'visagam' and category = ${t}`).map((r) => [r.id, r.body])),
  };
}
export async function close() {
  for (const end of closing) await end().catch(() => {});
  auth.close();
  await root.end({ timeout: 1 });
  await server.stop();
}

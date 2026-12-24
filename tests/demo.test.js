import test from "node:test";
import assert from "node:assert/strict";
import { exec } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { businessDay, memoryStore, post, viewFor } from "../functions/ledger.js";
import { practiceActors, practiceData } from "../src/practice.js";

const run = promisify(exec);
// Reads every file of a build as text, so a private value cannot hide in any of them.
async function contents(folder) {
  const files = (await readdir(folder, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
  assert(files.length > 3, "the build has files");
  return (await Promise.all(files.map((f) => readFile(join(f.parentPath, f.name), "latin1")))).join("\n");
}
test("the public demo contains no private settings, wherever they are saved", async (t) => {
  // A copy of the app with pretend private settings, so the real settings file is never touched.
  const copy = await mkdtemp(join(tmpdir(), "visagam-demo-test-"));
  t.after(() => rm(copy, { recursive: true, force: true }));
  for (const x of ["src", "public", "scripts", "functions/ledger.js", "index.html", "package.json"])
    await cp(x, join(copy, x), { recursive: true });
  await symlink(resolve("node_modules"), join(copy, "node_modules"), "junction");
  const names = [...(await readFile(".env.example", "utf8")).matchAll(/^(VITE_\w+)=/gm)].map((m) => m[1]);
  assert(names.includes("VITE_SHOP_PHONE"));
  const settings = (from) => ({
    ...Object.fromEntries(names.map((n) => [n, `decoy-${from}-${n}`])),
    VITE_SUPABASE_URL: `https://decoy${from}.supabase.co`,
    VITE_SUPABASE_PUBLISHABLE_KEY: `sb_publishable_decoy${from}`,
  });
  for (const file of ["", ".local", ".production", ".production.local", ".demo", ".demo.local"])
    await writeFile(
      join(copy, ".env" + file),
      Object.entries(settings("file" + file.replaceAll(".", "")))
        .map(([k, v]) => `${k}=${v}\n`)
        .join(""),
    );
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITE_")));
  await Promise.all([
    run("npm run build:demo", { cwd: copy, env: { ...clean, ...settings("computer") } }),
    run("npx vite build --outDir ordinary", { cwd: copy, env: clean }),
  ]);
  // An ordinary build does pick the settings up, so this test can see a leak.
  assert.match(await contents(join(copy, "ordinary")), /decoyfileproductionlocal/);
  const demo = await contents(join(copy, "dist-demo"));
  assert.deepEqual([...new Set(demo.match(/decoy[\w-]*/g))], []);
  // It cannot reach any server, and does not name the shop's town.
  assert.deepEqual([...new Set(demo.match(/supabase|firebase/gi))], []);
  const town = Buffer.from("சாயல்குடி").toString("latin1");
  assert(!/sayalkudi/i.test(demo) && !demo.includes(town), "the shop's town is not named");
});
for (const time of ["00:05", "06:00", "13:00", "23:55"])
  test(`sample data made at ${time} accepts new entries from every role`, async (t) => {
    const now = Date.parse(`2026-12-31T${time}:00+05:30`);
    t.mock.timers.enable({ apis: ["Date"], now });
    const data = await practiceData(),
      { owner, cashier, driver } = practiceActors,
      day = businessDay();
    let n = 0;
    const enter = async (actor, type, p) => {
      const event = { id: "new-" + ++n, format: 2, type, day, shop: actor.shop, uid: actor.uid, device: actor.device, p };
      const r = await post(memoryStore(data), event, actor);
      assert.equal(r.status, "posted", type + " by " + actor.role + ": " + r.reason);
      return r;
    };
    assert(Object.values(data.events).every((e) => !(e.at > now)), "nothing is dated in the future");
    assert.equal(Object.values(data.events).filter((e) => e.status === "review").length, 0);
    for (const [i, actor] of [owner, cashier].entries())
      await enter(actor, "sale", {
        load: "NEW-" + i, customer: "Demo Kumar", newCustomer: true, site: "Site", material: "Cement", unit: "bag",
        quantity: 2000, rate: 39000, dueDate: day,
        paid: 78000, mode: "Cash",
        book: Object.values(data.books).find((b) => b.collector === actor.uid).id,
        serial: Object.values(data.books).find((b) => b.collector === actor.uid).last + 1,
      });
    const book = Object.values(data.books).find((b) => b.collector === driver.uid);
    await enter(driver, "receipt", {
      customer: Object.keys(data.customers)[0], mode: "Cash", amount: 50000, book: book.id, serial: book.last + 1,
    });
    const trip = Object.values(data.trips).find((x) => x.driver === driver.uid && x.status === "Dispatched");
    await enter(driver, "deliver", { ref: trip.id, evidence: "Site" });
  });
test("each role in the demo sees only what the server would send them", async () => {
  const data = await practiceData(),
    before = structuredClone(data),
    see = (role) => viewFor(memoryStore(data), practiceActors[role]);
  const [owner, cashier, driver] = await Promise.all(["owner", "cashier", "driver"].map(see));
  assert.equal(Object.keys(owner.loads).length, Object.keys(data.loads).length);
  assert(owner.funds.drawer && !cashier.funds.drawer && !driver.funds.drawer);
  assert.deepEqual(Object.values(cashier.workers), [{ id: "Kumar" }]);
  assert(Object.keys(driver.trips).length > 0);
  for (const r of Object.values(driver.receipts)) assert.equal(r.collector, practiceActors.driver.uid);
  assert.deepEqual([driver.stock, driver.payouts, driver.workers], [{}, {}, {}]);
  // Looking at the data as another person must not change it.
  assert.deepEqual(data, before);
});

// Checks the shared (signed-in) app in a real browser with no signal. The build
// talks to a stand-in Supabase on this computer and never to the live project.
import { chromium } from "playwright-core";
import { build } from "vite";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { cacheBuild } from "./precache.mjs";
import { fakeSupabase } from "../tests/support/fake-supabase.mjs";

const shop = await fakeSupabase();
const root = await mkdtemp(join(tmpdir(), "visagam-offline-"));
process.env.VITE_SUPABASE_URL = shop.url;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_local";
process.env.VITE_SHOP_ID = "visagam";
await build({
  mode: "offline-check",
  // This folder has no .env files, so the live settings cannot be picked up.
  envDir: resolve("tests/support"),
  logLevel: "warn",
  build: { outDir: root, emptyOutDir: true },
});
await cacheBuild(root);
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
const site = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  try {
    const path = resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
    if (!path.startsWith(root)) throw Error();
    const file = await readFile(path);
    res.setHeader("content-type", types[extname(path)] || "application/octet-stream");
    res.end(file);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => site.listen(0, "127.0.0.1", ok));
const address = "http://127.0.0.1:" + site.address().port;

const owner = shop.addUser("owner@example.test", { role: "owner" });
shop.put("settings", "shop", { scope: "Pilot", stage: "2" });
const setup = async (type, p) => {
  const { status, body } = await shop.post(owner, type, p);
  assert.equal(status, 200, type + ": " + body.error);
};
await setup("customer", { customer: "Buyer", limit: 10000000 });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
});
const overview = (page) => page.getByRole("heading", { name: "Daily overview" });
const signInForm = (page) => page.getByLabel("Password");

// A counter phone that has signed in, been approved and opened the ledger once.
async function phone(name, { clock = false } = {}) {
  const email = name + "@example.test",
    who = shop.addUser(email, { role: "cashier" }, null);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => {
    navigator.storage.persist = async () => (window.keptStorage = true);
  });
  const self = { who, ctx, errors: [] };
  self.open = async () => {
    await self.page?.close();
    self.page = await ctx.newPage();
    self.page.on("pageerror", (e) => self.errors.push(e.message));
    if (clock) await self.page.clock.install();
    await self.page.goto(address);
    return self.page;
  };
  self.signIn = async () => {
    await self.page.getByLabel("Email").fill(email);
    await signInForm(self.page).fill("practice-only");
    await self.page.getByRole("button", { name: "Sign in" }).click();
  };
  // One hour passes on both sides.
  self.expire = async () => {
    shop.expireTokens(who.uid);
    await self.page.evaluate(() => {
      for (const key of Object.keys(localStorage))
        if (key.endsWith("-auth-token")) {
          const saved = JSON.parse(localStorage[key]);
          localStorage[key] = JSON.stringify({ ...saved, expires_at: 1 });
        }
    });
  };
  self.pay = async (rupees) => {
    const dialog = self.page.getByRole("dialog");
    await self.page.getByRole("button", { name: "Record payment", exact: true }).first().click();
    await dialog.getByLabel("Amount (₹)").fill(String(rupees));
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.waitFor({ state: "hidden" });
  };
  self.receipts = () =>
    Object.values(shop.table("receipts")).filter((r) => r.collector === who.uid);
  self.postedOnce = async (paise) => {
    const deadline = Date.now() + 15000;
    while (!self.receipts().length && Date.now() < deadline)
      await new Promise((ok) => setTimeout(ok, 100));
    // Sync again, so a second copy would have the chance to appear.
    await self.page.evaluate(() => window.dispatchEvent(new Event("online")));
    await new Promise((ok) => setTimeout(ok, 1500));
    assert.deepEqual(self.receipts().map((r) => r.amount), [paise], "receipt posted exactly once");
    assert.equal(
      shop.seen.filter((x) => x.event?.uid === who.uid && x.event.type === "receipt").length,
      1,
      "receipt sent exactly once",
    );
    await self.page.getByText("device entries awaiting").waitFor({ state: "hidden", timeout: 5000 });
  };
  await self.open();
  await self.signIn();
  await self.page.getByText("Device ID").waitFor();
  who.device = await self.page.evaluate(
    (uid) => localStorage.getItem("visagam-device-" + uid),
    who.uid,
  );
  shop.approve(who.uid, who.device);
  await setup("book", { book: "BK-" + name, collector: who.uid, start: 1, end: 50 });
  await self.page.getByRole("button", { name: "Check access" }).click();
  await overview(self.page).waitFor();
  await self.page.evaluate(() => navigator.serviceWorker.ready);
  self.page.setDefaultTimeout(8000);
  ctx.setDefaultTimeout(8000);
  return self;
}

const checks = {
  "an expired sign-in with no signal: the ledger opens, and the receipt posts exactly once": async () => {
    const p = await phone("main");
    await p.expire();
    await p.ctx.setOffline(true);
    await p.open();
    await overview(p.page).waitFor({ timeout: 5000 });
    await p.pay(250);
    await p.page.getByText("Saved on this device").waitFor();
    await p.open();
    await p.page.getByText("1 device entries awaiting").waitFor();
    assert.equal(p.receipts().length, 0);
    assert.equal(await p.page.evaluate(() => window.keptStorage), true, "asked to keep storage");
    await p.ctx.setOffline(false);
    await p.postedOnce(25000);
    await overview(p.page).waitFor();
    assert.deepEqual(p.errors, []);
  },
  "the signal returns before the sign-in can be renewed: the ledger stays open": async () => {
    const p = await phone("slow", { clock: true });
    await p.ctx.setOffline(true);
    await p.pay(300);
    await p.expire();
    let blocked = true;
    await p.ctx.route("**/auth/v1/token*", (route) =>
      blocked ? route.abort("connectionfailed") : route.continue(),
    );
    await p.ctx.setOffline(false);
    // Renewal gives up after 30 seconds and is not tried again for a minute.
    for (let n = 0; n < 8; n++) {
      await p.page.clock.runFor(5000);
      await new Promise((ok) => setTimeout(ok, 150));
    }
    await overview(p.page).waitFor();
    assert.equal(p.receipts().length, 0);
    blocked = false;
    for (let n = 0; n < 20 && !p.receipts().length; n++) {
      await p.page.clock.runFor(5000);
      await new Promise((ok) => setTimeout(ok, 150));
    }
    await p.postedOnce(30000);
    await overview(p.page).waitFor();
    assert(!shop.seen.some((x) => x.status === 403 && x.event?.uid === p.who.uid));
  },
  "signing out with no signal closes the ledger, and it stays closed": async () => {
    const p = await phone("signout");
    await p.expire();
    await p.ctx.setOffline(true);
    await p.open();
    await p.page.getByRole("button", { name: "Open navigation" }).click();
    await p.page.getByRole("button", { name: "Sign out" }).click();
    await signInForm(p.page).waitFor({ timeout: 3000 });
    await p.open();
    await signInForm(p.page).waitFor({ timeout: 3000 });
    assert.equal(await overview(p.page).count(), 0);
  },
  "a refused phone closes, and stays closed with no signal": async () => {
    const p = await phone("refused");
    shop.put("devices", p.who.device, { uid: p.who.uid, active: false });
    await p.page.evaluate(() => window.dispatchEvent(new Event("online")));
    await p.page.getByText("Check shop access").waitFor();
    await p.ctx.setOffline(true);
    await p.open();
    await p.page.getByText("Device ID").waitFor();
    assert.equal(await overview(p.page).count(), 0);
  },
  "a blocked account closes on reconnect; its unsent receipt posts after signing in again": async () => {
    const p = await phone("blocked");
    await p.expire();
    await p.ctx.setOffline(true);
    await p.open();
    await p.pay(400);
    shop.refuseRenewals(p.who.uid);
    await p.ctx.setOffline(false);
    await signInForm(p.page).waitFor();
    assert.equal(p.receipts().length, 0);
    await p.signIn();
    await p.postedOnce(40000);
  },
};
let failed = 0;
try {
  const only = process.argv[2];
  await Promise.all(
    Object.entries(checks)
      .filter(([name]) => !only || name.includes(only))
      .map(async ([name, run]) => {
        try {
          await run();
          console.log("PASS  " + name);
        } catch (e) {
          failed++;
          console.log("FAIL  " + name + "\n      " + e.message.split("\n").slice(0, 4).join("\n      "));
        }
      }),
  );
} finally {
  await browser.close();
  await Promise.all([shop.close(), new Promise((ok) => site.close(ok))]);
  await rm(root, { recursive: true, force: true });
}
if (failed) process.exitCode = 1;

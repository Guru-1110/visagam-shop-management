// Opens the shared (signed-in) app in a real browser. The build talks to a stand-in
// Supabase on this computer and never to the live project.
import { chromium } from "playwright-core";
import { build } from "vite";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { cacheBuild } from "../../scripts/precache.mjs";
import { fakeSupabase } from "./fake-supabase.mjs";

export const shop = await fakeSupabase();
const root = await mkdtemp(join(tmpdir(), "visagam-check-"));
process.env.VITE_SUPABASE_URL = shop.url;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_local";
process.env.VITE_SHOP_ID = "visagam";
await build({
  mode: "shop-check",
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

export const owner = shop.addUser("owner@example.test", { role: "owner" });
shop.put("settings", "shop", { scope: "Pilot", stage: "2" });
export const setup = async (type, p) => {
  const r = await shop.post(owner, type, p, { format: 2 });
  assert.equal(r.status, 200, type + ": " + r.body.error);
  return r;
};

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
});
export const overview = (page) => page.getByRole("heading", { name: "Daily overview" });
export const signInForm = (page) => page.getByLabel("Password");

// A phone that has signed in, been approved and opened the ledger once.
export async function phone(name, { clock = false, role = "cashier", approved } = {}) {
  const email = name + "@example.test",
    who = shop.addUser(email, { role }, null);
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
  await self.open();
  await self.signIn();
  // Wait until the server has refused this new phone, then approve it.
  await self.page.getByText("Check shop access").waitFor();
  who.device = await self.page.evaluate(
    (uid) => localStorage.getItem("visagam-device-" + uid),
    who.uid,
  );
  shop.approve(who.uid, who.device);
  await approved?.(who);
  await self.page.getByRole("button", { name: "Check access" }).click();
  await overview(self.page).waitFor();
  await self.page.evaluate(() => navigator.serviceWorker.ready);
  self.page.setDefaultTimeout(8000);
  ctx.setDefaultTimeout(8000);
  return self;
}

// Runs the checks at the same time, each with its own phones, and prints every result.
export async function runChecks(checks) {
  let failed = 0;
  const only = process.argv[2];
  try {
    await Promise.all(
      Object.entries(checks)
        .filter(([name]) => !only || name.includes(only))
        .map(async ([name, run]) => {
          try {
            await run();
            console.log("PASS  " + name);
          } catch (e) {
            failed++;
            console.log("FAIL  " + name + "\n      " + e.message.split("\n").slice(0, 6).join("\n      "));
          }
        }),
    );
  } finally {
    await browser.close();
    await Promise.all([shop.close(), new Promise((ok) => site.close(ok))]);
    await rm(root, { recursive: true, force: true });
  }
  if (failed) process.exitCode = 1;
}

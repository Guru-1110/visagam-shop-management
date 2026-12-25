// Opens the shared (signed-in) app in a real browser. The build talks to a stand-in
// Supabase on this computer and never to the live project.
import { chromium } from "playwright-core";
import { build } from "vite";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { cacheBuild } from "../../scripts/precache.mjs";
import { fakeSupabase } from "./fake-supabase.mjs";
import { runAll, serve } from "./site.mjs";

export const shop = await fakeSupabase();
const root = await mkdtemp(join(tmpdir(), "visagam-check-"));
process.env.VITE_SUPABASE_URL = shop.url;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_local";
process.env.VITE_SHOP_ID = "visagam";
process.env.VITE_SHOP_GSTIN = "33TESTONLY0000Z";
process.env.VITE_SHOP_ADDRESS = "12 Sample Street, Bus Stand Road\nSample Town 600000";
process.env.VITE_SHOP_PHONE = "90000 00000";
await build({
  mode: "shop-check",
  // This folder has no .env files, so the live settings cannot be picked up.
  envDir: resolve("tests/support"),
  logLevel: "warn",
  build: { outDir: root, emptyOutDir: true },
});
await cacheBuild(root);
const site = await serve(root);
const { address } = site;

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
  await self.page.getByText("Not signed in to the shop yet").waitFor();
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

// A phone with short commands for the menus and forms.
export async function person(name, role) {
  const p = await phone(name, { role });
  const { page } = p,
    dialog = page.getByRole("dialog"),
    // The box next to a label. The label's own text also holds the dropdown's options.
    box = (label) =>
      dialog
        .locator("label")
        .filter({ has: page.locator("span").getByText(label, { exact: true }) })
        .locator("select, input");
  return Object.assign(p, {
    dialog,
    box,
    go: async (title) => {
      await page.getByRole("button", { name: /Open navigation|பட்டியலைத் திற/ }).click();
      await page.locator(".sidebar").getByRole("button", { name: title }).click();
    },
    tab: (title) => page.locator(".tabs").getByRole("button", { name: title, exact: true }).click(),
    // Opens a form from the page's main button, first action or "More actions".
    act: async (title) => {
      const more = page.getByText("More actions");
      const button = page.locator(".content").getByRole("button", { name: title, exact: true }).first();
      if (!(await button.isVisible())) await more.click();
      await button.click();
      await dialog.waitFor();
      await p.fits(title);
    },
    // Fetches the newest records now, instead of waiting for the next minute.
    refresh: async () => {
      await page.reload();
      await overview(page).waitFor();
      const seen = Math.max(0, ...Object.values(shop.table("events")).map((x) => x.at));
      await page.waitForFunction(
        async (seen) => {
          const db = await new Promise((ok) => (indexedDB.open("visagam-fresh-v1").onsuccess = (e) => ok(e.target.result)));
          const saved = await new Promise(
            (ok) => (db.transaction("workspaces").objectStore("workspaces").getAll().onsuccess = (e) => ok(e.target.result)),
          );
          db.close();
          return saved.some((x) => x.updated >= seen);
        },
        seen,
        { polling: 100 },
      );
    },
    // Every box must be inside the phone's screen, not cut off at the edge.
    fits: async (title) => {
      const cut = await dialog.evaluate((d) => {
        const edge = d.getBoundingClientRect().right;
        return [...d.querySelectorAll("input, select, textarea")]
          .filter((x) => x.getBoundingClientRect().right > edge)
          .map((x) => x.closest("label")?.querySelector("span")?.textContent || x.name || x.type);
      });
      assert.deepEqual(cut, [], title + ": boxes cut off");
    },
    choose: (label, option) => box(label).selectOption(option),
    fill: (label, value) => box(label).fill(value),
    save: async () => {
      await dialog.getByRole("button", { name: "Save entry" }).click();
      await dialog.waitFor({ state: "hidden" });
    },
    options: (label) => box(label).locator("option").allTextContents(),
  });
}

// Someone at the counter with their own receipt book, and short commands for the bill form.
export async function counter(name, role = "cashier", ready) {
  const p = await person(name, role);
  await setup("book", { book: name, collector: p.who.uid, forDevice: p.who.device, start: 1, end: 50 });
  await ready;
  await p.refresh();
  const { page, dialog } = p;
  return Object.assign(p, {
    newBill: async (customer, quantity) => {
      await page.getByRole("button", { name: "New bill" }).first().click();
      await dialog.getByPlaceholder("Type a name or choose a saved customer").fill(customer);
      await p.fill("Delivery site", "Lake Road");
      await p.fill("Quantity", String(quantity));
    },
    press: (name) => dialog.getByRole("button", { name, exact: true }).click(),
    send: async (name = "Save entry") => {
      await p.fits(name);
      await dialog.getByRole("button", { name }).click();
      await dialog.waitFor({ state: "hidden" });
    },
    // The boxes of one item, when a bill has several.
    item: (n) => {
      const part = dialog.locator("fieldset").nth(n - 1),
        box = (label) => part.locator("label").filter({ has: page.locator("span").getByText(label, { exact: true }) }).locator("select, input");
      return {
        part,
        box,
        fill: async (material, quantity) => {
          await box("Material").selectOption(material);
          await box("Quantity").fill(String(quantity));
        },
      };
    },
    row: (text) => page.locator("tbody tr").filter({ hasText: text }).first(),
    details: (text) => p.row(text).getByRole("button", { name: /View details/ }).click(),
  });
}
export const cash = "Cash received now (₹) · optional",
  bank = "UPI or Bank received (₹) · optional",
  reference = "UPI or bank reference · optional",
  phoneBox = "Customer’s phone number";
export const of = (table, customer) =>
  Object.values(shop.table(table)).filter((x) => x.customer === customer);


export const runChecks = (checks) =>
  runAll(checks, async () => {
    await browser.close();
    await Promise.all([shop.close(), site.close()]);
    await rm(root, { recursive: true, force: true });
  });

// Builds the public demo with the real command and uses it as a visitor would.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { loadEnv } from "vite";
import { runAll, serve } from "../tests/support/site.mjs";

execSync("npm run build:demo", { stdio: ["ignore", "ignore", "inherit"] });
const site = await serve(resolve("dist-demo"));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
});
const morning = Date.parse("2026-12-24T09:00:00+05:30"),
  oneDay = 86400000;

async function visitor({ width = 390, time, address = site.address } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 } });
  if (time) await ctx.clock.setFixedTime(time);
  const self = { ctx, errors: [], outside: [] };
  ctx.on("request", (r) => {
    if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(address)) self.outside.push(r.url());
  });
  self.tab = async () => {
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => self.errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(address);
    await page.getByRole("heading", { name: "Daily overview" }).waitFor();
    return page;
  };
  self.page = await self.tab();
  return self;
}
const go = async (page, title) => {
  await page.locator(".mobile-toggle").click();
  await page.locator(".sidebar").getByRole("button", { name: title }).click();
};
const as = async (page, role) => {
  await page.getByRole("button", { name: role, exact: true }).click();
  await page.locator(`.demo-roles [aria-pressed="true"]`).getByText(role).waitFor();
};
const fillBill = async (page, customer) => {
  await page.getByRole("button", { name: "New bill" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("Type a name or choose a saved customer").fill(customer);
  await dialog.getByLabel("Delivery site").fill("Lake Road");
  await dialog.getByRole("button", { name: "Paid in full · Cash" }).click();
  return dialog;
};
const bill = async (page, customer) => {
  const dialog = await fillBill(page, customer);
  await dialog.getByRole("button", { name: "Save entry" }).click();
  await dialog.waitFor({ state: "hidden" });
};
const hasBill = async (page, customer) => {
  await go(page, "Sales & bills");
  await page.locator("tbody tr").first().waitFor();
  return (await page.locator("tbody tr").filter({ hasText: customer }).count()) > 0;
};
const fresh = (page) => page.getByText("Fresh sample data is ready").waitFor();

const checks = {
  "a stuck phone recovers after upload and keeps its bill offline": async () => {
    const root = await mkdtemp(join(tmpdir(), "visagam-upgrade-"));
    const oldSite = await serve(root);
    try {
      await cp("dist-demo", root, { recursive: true });
      const path = join(root, "sw.js"), fixed = await readFile(path);
      // Reproduce the old worker's redirected navigation response on this origin.
      await writeFile(path, `
        const shell = () => caches.open("visagam-shell-old");
        self.oninstall = e => e.waitUntil(shell().then(c => c.addAll(["/index.html"])));
        self.onactivate = e => e.waitUntil(self.clients.claim());
        self.onfetch = e => {
          if (e.request.mode === "navigate") e.respondWith(shell().then(c => c.match("/index.html")));
        };`);
      const v = await visitor({ address: oldSite.address });
      await v.page.evaluate(() => navigator.serviceWorker.ready);
      await bill(v.page, "Before upload");
      await v.page.close();
      const stuck = await v.ctx.newPage();
      await assert.rejects(stuck.goto(oldSite.address), /net::ERR_FAILED/);
      await stuck.close();
      await writeFile(path, fixed);
      // Only normal visits trigger the update. Leave the registration and all site data intact.
      const retry = await v.ctx.newPage();
      for (let i = 0; ; i++) {
        try {
          await retry.goto(oldSite.address);
          break;
        } catch (err) {
          if (i >= 14 || !err.message.includes("net::ERR_FAILED")) throw err;
          await new Promise((ok) => setTimeout(ok, 1000));
        }
      }
      await retry.getByRole("heading", { name: "Daily overview" }).waitFor();
      assert.deepEqual(await retry.evaluate(async () => [
        (await caches.keys()).includes("visagam-shell-old"), !!(await caches.match("/")),
      ]), [false, true]);
      await retry.close();
      await v.ctx.setOffline(true);
      assert(await hasBill(await v.tab(), "Before upload"));
      await v.ctx.close();
    } finally {
      await oldSite.close();
      await rm(root, { recursive: true, force: true });
    }
  },
  "Cloudflare redirect: open, close, reopen, reload and open offline": async () => {
    const redirect = await fetch(site.address + "/index.html", { redirect: "manual" });
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.get("location"), "/");
    const v = await visitor();
    await v.page.evaluate(() => navigator.serviceWorker.ready);
    await v.page.close();
    const again = await v.tab();
    await again.reload();
    await again.getByRole("heading", { name: "Daily overview" }).waitFor();
    await again.close();
    await v.ctx.setOffline(true);
    const offline = await v.tab();
    await v.ctx.setOffline(false);
    // Evict just the page. The next navigation must fall back to the network.
    assert.equal(await offline.evaluate(async () => {
      const name = (await caches.keys()).find((key) => key.startsWith("visagam-shell-"));
      return (await caches.open(name)).delete("/");
    }), true);
    await offline.reload();
    await offline.getByRole("heading", { name: "Daily overview" }).waitFor();
    assert.deepEqual(v.errors, []);
  },
  "opened the next day: the sample data is from today and a new bill saves": async () => {
    const v = await visitor({ time: morning });
    await bill(v.page, "First day visitor");
    assert(await hasBill(v.page, "First day visitor"));
    // The same day, a reload keeps the visitor's own entries.
    await v.page.reload();
    assert(await hasBill(v.page, "First day visitor"));
    await v.ctx.clock.setFixedTime(morning + oneDay);
    await v.page.reload();
    await v.page.getByText(/25 December 2026/i).waitFor();
    assert.equal(await v.page.getByText("Not closed yet").count(), 0);
    await bill(v.page, "Second day visitor");
    assert(await hasBill(v.page, "Second day visitor"));
    assert(!(await hasBill(v.page, "First day visitor")));
    assert.deepEqual(v.errors, []);
  },
  "left open overnight: saving renews the sample data, then a new bill saves": async () => {
    const v = await visitor({ time: morning });
    const dialog = await fillBill(v.page, "Night visitor");
    await v.ctx.clock.setFixedTime(morning + oneDay);
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await fresh(v.page);
    await dialog.waitFor({ state: "hidden" });
    await bill(v.page, "Morning visitor");
    // Coming back to the page is enough to renew it too.
    await v.ctx.clock.setFixedTime(morning + 2 * oneDay);
    await v.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await fresh(v.page);
    await bill(v.page, "Third day visitor");
    assert(!(await hasBill(v.page, "Morning visitor")));
    assert.deepEqual(v.errors, []);
  },
  "owner, cashier and driver share one ledger, and each sees only their part": async () => {
    const v = await visitor(),
      { page } = v;
    await as(page, "Cashier");
    await bill(page, "Shared customer");
    await go(page, "Collections");
    assert.equal(await page.getByRole("cell", { name: "Drawer", exact: true }).count(), 0);
    await as(page, "Driver");
    assert.equal(await page.getByRole("button", { name: "New bill" }).count(), 0);
    await page.locator(".mobile-toggle").click();
    const pages = await page.locator(".sidebar nav button").allTextContents();
    assert(!pages.some((x) => /Sales|Wages/.test(x)), pages.join());
    await page.locator(".scrim").click({ position: { x: 380, y: 400 } });
    // Drivers have no bills page, so their first page must not link to it.
    assert.equal(await page.getByRole("button", { name: "View all bills" }).count(), 0, "a driver is sent to an empty page");
    await page.locator(".content").getByRole("button", { name: "Record payment" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Amount (₹)").fill("1234");
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.waitFor({ state: "hidden" });
    // The role is kept on reload. A second tab can be another person in the same ledger.
    await page.reload();
    await page.locator(`.demo-roles [aria-pressed="true"]`).getByText("Driver").waitFor();
    const owner = await v.tab();
    assert(await hasBill(owner, "Shared customer"));
    await go(owner, "Collections");
    await owner.locator("tbody tr").filter({ hasText: "₹1,234" }).getByText("Kumar").waitFor();
    assert.deepEqual(v.errors, []);
  },
  "a cashier bills on credit at once, and the owner sees it; when the owner wants to be asked, the bill waits": async () => {
    const v = await visitor(),
      { page } = v,
      dialog = page.getByRole("dialog");
    await as(page, "Cashier");
    await fillBill(page, "Quick visitor");
    await dialog.getByRole("button", { name: "Pay later" }).click();
    await dialog.getByText("This is above the credit limit. You can still save this bill.").waitFor();
    await dialog.getByLabel("Customer’s phone number").fill("9876500002");
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.waitFor({ state: "hidden" });
    assert(await hasBill(page, "Quick visitor"));
    await as(page, "Owner");
    await page.locator(".credit-today tbody tr").filter({ hasText: "Quick visitor" }).getByText("Devi").waitFor();
    await go(page, "Shop settings");
    await page.locator(".more-actions summary").click();
    await page.locator(".actions").getByRole("button", { name: "Shop settings" }).click();
    await dialog.getByLabel("Ask the owner before giving credit").check();
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.waitFor({ state: "hidden" });
    await as(page, "Cashier");
    await fillBill(page, "Credit visitor");
    await dialog.getByRole("button", { name: "Pay later" }).click();
    await dialog.getByLabel("Customer’s phone number").fill("9876500001");
    await dialog.getByRole("button", { name: "Send for approval" }).click();
    await dialog.waitFor({ state: "hidden" });
    assert(!(await hasBill(page, "Credit visitor")));
    await as(page, "Owner");
    await page.getByRole("button", { name: "See bills" }).click();
    const row = page.locator("tbody tr").filter({ hasText: "Credit visitor" });
    await row.getByRole("button", { name: /View details/ }).click();
    await dialog.getByRole("button", { name: /^Approve ₹/ }).click();
    await dialog.waitFor({ state: "hidden" });
    await row.getByText("Approved").waitFor();
    assert(await hasBill(page, "Credit visitor"));
    // The sample has one UPI payment to verify.
    await page.locator("tbody tr").filter({ hasText: "Valli Homes" }).getByRole("button", { name: /View details/ }).click();
    await dialog.getByText("Payment not verified. Do not deliver yet").waitFor();
    assert.equal(await dialog.getByText("GSTIN").count(), 0, "GSTIN shows only when it is set");
    await dialog.getByRole("button", { name: "Close" }).click();
    await go(page, "Overview");
    const card = page.locator(".to-verify li").filter({ hasText: "Valli Homes" });
    await page.getByText("Payments to verify · 1").waitFor();
    await card.getByRole("button", { name: "Verified", exact: true }).click();
    await page.getByText("Payments to verify · 0").waitFor();
    await go(page, "Sales & bills");
    await page.locator("tbody tr").filter({ hasText: "Valli Homes" }).getByText("Paid").waitFor();
    assert.deepEqual(v.errors, []);
  },
  "reset clears the visitor's entries in every open tab": async () => {
    const v = await visitor(),
      other = await v.tab();
    await bill(v.page, "Reset visitor");
    assert(await hasBill(other, "Reset visitor"));
    await v.page.getByRole("button", { name: "Reset" }).click();
    await fresh(v.page);
    await fresh(other);
    for (const page of [v.page, other]) assert(!(await hasBill(page, "Reset visitor")));
    await bill(v.page, "After reset");
    assert.deepEqual(v.errors, []);
  },
  "a small phone, in English and Tamil: the label shows and nothing is cut off": async () => {
    const v = await visitor({ width: 320 }),
      { page } = v;
    const fits = async (role) => {
      const cut = await page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll(".demo-bar *")]
          .filter((x) => x.scrollWidth > Math.max(x.clientWidth, 1) + 1 && getComputedStyle(x).display !== "inline")
          .map((x) => x.className || x.tagName));
      assert.deepEqual(cut, [], role + ": cut off");
    };
    await page.getByText("Demo · sample data only").waitFor();
    for (const role of ["Owner", "Cashier", "Driver"]) (await as(page, role), await fits(role));
    await page.getByRole("button", { name: "தமிழ்" }).click();
    await page.getByText("மாதிரி · பயிற்சி தரவு மட்டும்").waitFor();
    for (const role of ["உரிமையாளர்", "காசாளர்", "ஓட்டுநர்"]) (await as(page, role), await fits(role));
    assert.deepEqual(v.errors, []);
  },
  "several items on one bill; with no signal a slip prints, and the bill gets the same code later": async () => {
    const v = await visitor(),
      { page } = v,
      dialog = page.getByRole("dialog");
    // The sample bill with three items is one row, partly paid.
    await go(page, "Sales & bills");
    const sample = page.locator("tbody tr").filter({ hasText: "VB-1059" });
    assert.equal(await sample.count(), 1);
    await sample.getByText("3 items").waitFor();
    await sample.getByText("Partial").waitFor();
    await v.ctx.setOffline(true);
    await fillBill(page, "Slip visitor");
    await dialog.getByRole("button", { name: "Add item" }).click();
    await dialog.locator("fieldset").nth(1).getByLabel("Material").selectOption("Cement");
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.evaluate(() => (window.print = () => {}));
    await page.locator(".saved-panel").getByRole("button", { name: "Print provisional slip" }).click();
    await dialog.getByText("Not a final bill").waitFor();
    const code = await dialog.locator(".paper-facts .strong dd").first().textContent();
    await dialog.getByRole("button", { name: "Close" }).click();
    assert.equal(await page.locator("tbody tr").filter({ hasText: "Slip visitor" }).count(), 0, "not a bill yet");
    // Another person has another phone, so the waiting entry is not on it.
    await as(page, "Cashier");
    assert.equal(await page.getByText("awaiting sync").count(), 0);
    await as(page, "Owner");
    await page.getByText("awaiting sync").waitFor();
    await v.ctx.setOffline(false);
    await page.getByText("awaiting sync").waitFor({ state: "detached" });
    await go(page, "Sales & bills");
    await page.locator("tbody tr").filter({ hasText: "Slip visitor" }).getByRole("button", { name: /View details/ }).click();
    await dialog.locator(".paper").getByText(code, { exact: true }).waitFor();
    assert.deepEqual(v.errors, []);
  },
  "dues and reminders: the message is shown, and WhatsApp is never opened": async () => {
    const v = await visitor(),
      { page } = v,
      dialog = page.getByRole("dialog"),
      asked = [];
    v.ctx.on("request", (r) => new URL(r.url()).hostname !== "127.0.0.1" && asked.push(r.url()));
    v.ctx.on("page", () => asked.push("a new window"));
    await go(page, "Dues");
    const row = (name) => page.locator(".remind-group li").filter({ hasText: name });
    for (const [group, name] of [["overdue", "Karthik Traders"], ["overdue", "Rani Tea Stall"], ["today", "Lakshmi Stores"], ["tomorrow", "Anbu Homes"]])
      await page.locator(".remind-group." + group).getByText(name).waitFor();
    // A promised date takes the customer out of the reminders, not out of the dues.
    assert.equal(await row("Muthu Constructions").count(), 0);
    await page.locator(".dues-table tbody tr").filter({ hasText: "Muthu Constructions" }).getByText("Reminders paused").waitFor();
    await row("Karthik Traders").getByRole("button", { name: "Send on WhatsApp" }).click();
    await dialog.getByText("WhatsApp is never opened").waitFor();
    assert.match(await dialog.locator(".message-text").innerText(), /வணக்கம் Karthik Traders[^]*95 நாள் தாமதம்[^]*மொத்த நிலுவை: ₹20,500/);
    assert.equal(await dialog.locator("a").count(), 0, "there is no link to follow");
    await dialog.getByRole("tab", { name: "English" }).click();
    assert.match(await dialog.locator(".message-text").innerText(), /Dear Karthik Traders[^]*95 days late[^]*Total remaining: ₹20,500/);
    for (const lang of ["Tamil", "English"])
      await dialog.getByRole("button", { name: "Mark " + lang + " as opened (demo)" }).click();
    await dialog.locator(".message-opened").waitFor();
    assert.equal(await dialog.locator("time").count(), 2);
    await dialog.locator(".modal-foot").getByRole("button", { name: "Close" }).click();
    await row("Karthik Traders").getByText("Reminder opened").waitFor();
    await row("Rani Tea Stall").getByRole("button", { name: "Send on WhatsApp" }).click();
    await dialog.getByRole("button", { name: "Add phone number" }).click();
    await dialog.getByLabel("Verified phone").fill("90000 00099");
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.getByText("+919000000099").waitFor();
    await dialog.locator(".modal-foot").getByRole("button", { name: "Close" }).click();
    for (const role of ["Cashier", "Driver"]) {
      await as(page, role);
      assert.equal(await page.locator(".sidebar").getByRole("button", { name: "Dues" }).count(), 0, role);
    }
    assert.deepEqual(asked, []);
    assert.deepEqual(v.errors, []);
  },
  "works with no signal, and never contacts another site": async () => {
    const v = await visitor();
    await v.page.evaluate(() => navigator.serviceWorker.ready);
    await v.ctx.setOffline(true);
    await v.page.reload();
    await v.page.getByRole("heading", { name: "Daily overview" }).waitFor();
    await v.page.getByRole("button", { name: "Record payment" }).first().click();
    const dialog = v.page.getByRole("dialog");
    await dialog.getByLabel("Amount (₹)").fill("250");
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(v.outside, []);
    assert.deepEqual(v.errors, []);
  },
  "a file added to an entry can be opened again": async () => {
    const v = await visitor(),
      { page } = v;
    const dialog = await fillBill(page, "File visitor");
    await dialog.getByRole("button", { name: "More details" }).click();
    await dialog.locator("input[type=file]").setInputFiles({
      name: "slip.png", mimeType: "image/png", buffer: Buffer.from("89504e470d0a1a0a", "hex"),
    });
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.waitFor({ state: "hidden" });
    await go(page, "Shop settings");
    await page.locator("tbody tr").first().getByRole("button", { name: /View details/ }).click();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Download document" }).click(),
    ]);
    assert.equal(file.suggestedFilename(), "slip.png");
    assert.deepEqual(v.errors, []);
  },
  // Compares with this computer's real settings. Prints only the name of a setting, never its value.
  "none of this computer's private settings are in the demo": async () => {
    const files = (await readdir("dist-demo", { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
    const text = (await Promise.all(files.map((f) => readFile(join(f.parentPath, f.name), "utf8")))).join("\n");
    const digits = text.replace(/[\s()+-]/g, "");
    for (const [name, value] of Object.entries(loadEnv("production", process.cwd(), "VITE_"))) {
      if (name === "VITE_SHOP_ID") continue; // The shop's public name, also in the logo.
      const parts = value.split("\n").map((x) => x.trim()).filter((x) => x.length > 3);
      assert(!parts.some((x) => text.includes(x)), name + " is in the demo");
      if (name === "VITE_SHOP_PHONE") {
        const phone = value.replace(/\D/g, "").slice(-10);
        assert(phone.length < 10 || !digits.includes(phone), name + " is in the demo");
      }
    }
  },
};
await runAll(checks, async () => {
  await browser.close();
  await site.close();
});

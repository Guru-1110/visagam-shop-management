// Opens the practice shop in a real browser: a computer, then a phone, in English and Tamil.
import { chromium } from "playwright-core";
import { build } from "vite";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { cacheBuild } from "./precache.mjs";
import { serve } from "../tests/support/site.mjs";
// The practice shop has no settings, so none of this computer's are used.
for (const name of Object.keys(process.env)) if (/^VITE_/i.test(name)) delete process.env[name];
const root = await mkdtemp(join(tmpdir(), "visagam-practice-"));
await build({ envFile: false, logLevel: "warn", build: { outDir: root, emptyOutDir: true } });
await cacheBuild(root);
const site = await serve(root);
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    headless: true,
  });
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 960 },
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(site.address);
  await p.getByRole("heading", { name: "Daily overview" }).waitFor();
  await p.evaluate(() => navigator.serviceWorker.ready);
  await mkdir("artifacts", { recursive: true });
  await p.screenshot({ path: "artifacts/desktop.png", fullPage: true });
  await p.getByRole("button", { name: "New bill" }).click();
  const dlg = p.getByRole("dialog");
  await dlg.getByLabel("Delivery site").fill("சாயல்குடி");
  await dlg.getByLabel("Rate (₹)").fill("1200");
  await dlg.getByPlaceholder("Type a name or choose a saved customer").fill("Murugan Builders");
  await dlg.getByRole("button", { name: "More details" }).click();
  await dlg.getByLabel("Load reference").fill("LOAD-BROWSER");
  await dlg.getByRole("button", { name: "Pay later" }).click();
  await dlg.getByRole("button", { name: "Save entry" }).click();
  await dlg.waitFor({ state: "hidden" });
  await p.getByRole("button", { name: "View all bills" }).click();
  await p.getByRole("button", { name: "Customers", exact: true }).click();
  const customerRow = p
    .locator("tbody tr")
    .filter({ hasText: "Murugan Builders" });
  await customerRow.getByRole("button", { name: "Edit name" }).click();
  await dlg.getByLabel("Customer name").fill("Murugan Trading");
  await dlg.getByRole("button", { name: "Save entry" }).click();
  await p.locator("tbody tr").filter({ hasText: "Murugan Trading" }).waitFor();
  await p.getByRole("button", { name: "Bills", exact: true }).click();
  await p.getByRole("textbox", { name: "Search records" }).fill("LOAD-BROWSER");
  assert.equal(await p.locator("tbody tr").count(), 1);
  await p.getByRole("button", { name: "View details LOAD-BROWSER" }).click();
  await p.getByRole("heading", { name: /Sales bill.*VB-\d{6}/ }).waitFor();
  await p.getByRole("button", { name: "Close", exact: true }).click();
  await p.getByRole("button", { name: "தமிழ்", exact: true }).click();
  assert.equal(await p.locator("html").getAttribute("lang"), "ta");
  await p.getByRole("button", { name: "விவரம் LOAD-BROWSER" }).click();
  await dlg.getByText(/சாயல்குடி/).waitFor();
  await dlg.getByText(/Murugan Trading/).waitFor();
  const pdf = await p.pdf({ path: "artifacts/tamil-bill.pdf", format: "A4" });
  assert(pdf.length > 1000);
  await dlg.locator(".modal-title button").click();
  await ctx.setOffline(true);
  await p.reload();
  await p.getByRole("heading", { name: "இன்றைய மேலோட்டம்" }).waitFor();
  await p.getByRole("button", { name: "English", exact: true }).click();
  await p.getByRole("button", { name: "Record payment", exact: true }).click();
  const firstNumber = Number(
    (await dlg.locator(".receipt-number strong").textContent())
      .split("-")
      .at(-1),
  );
  assert.equal(await dlg.getByLabel("Slip number").count(), 0);
  await dlg.getByLabel("Amount (₹)").fill("250");
  await dlg.getByRole("button", { name: "Save entry" }).click();
  await dlg.waitFor({ state: "hidden" });
  await p.reload();
  await p.getByRole("heading", { name: "Daily overview" }).waitFor();
  await p.getByRole("button", { name: "Record payment", exact: true }).click();
  assert.equal(
    Number(
      (await dlg.locator(".receipt-number strong").textContent())
        .split("-")
        .at(-1),
    ),
    firstNumber + 1,
  );
  await dlg.getByRole("button", { name: "Cancel" }).click();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "artifacts/mobile.png", fullPage: true });
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  await p.getByRole("button", { name: "Open navigation" }).click();
  await p.getByRole("button", { name: "Dispatch & stock" }).click();
  await p.getByRole("heading", { name: "Dispatch & stock" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS  Desktop billing, PDF view, Tamil, offline reload/receipt, mobile navigation and layout passed.",
  );
} finally {
  await browser?.close();
  await site.close();
  await rm(root, { recursive: true, force: true });
}

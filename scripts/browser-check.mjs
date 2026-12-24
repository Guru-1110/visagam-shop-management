import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { resolve, extname } from "node:path";
import assert from "node:assert/strict";
const root = resolve("dist");
const server = createServer(async (req, res) => {
  try {
    const u = new URL(req.url, "http://localhost");
    const path = resolve(
      root,
      "." + (u.pathname === "/" ? "/index.html" : u.pathname),
    );
    if (!path.startsWith(root)) throw Error();
    const file = await readFile(path);
    res.setHeader(
      "content-type",
      {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".webmanifest": "application/manifest+json",
        ".png": "image/png",
      }[extname(path)] || "application/octet-stream",
    );
    res.end(file);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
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
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("http://127.0.0.1:" + server.address().port);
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
  await p.getByRole("textbox", { name: "Search records" }).fill("VB-000001");
  assert.equal(await p.locator("tbody tr").count(), 1);
  await p.getByRole("button", { name: "View details LOAD-BROWSER" }).click();
  await p.getByRole("heading", { name: /Sales bill.*VB-000001/ }).waitFor();
  await p.getByRole("button", { name: "Close", exact: true }).click();
  await p.getByRole("button", { name: "தமிழ்", exact: true }).click();
  assert.equal(await p.locator("html").getAttribute("lang"), "ta");
  await p.getByRole("button", { name: "விவரம் LOAD-BROWSER" }).click();
  await dlg.getByText(/சாயல்குடி/).waitFor();
  await dlg.getByText(/Murugan Trading/).waitFor();
  const pdf = await p.pdf({ path: "artifacts/tamil-bill.pdf", format: "A4" });
  assert(pdf.length > 1000);
  await dlg.getByRole("button", { name: "Close", exact: true }).click();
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
    "Desktop billing, PDF view, Tamil, offline reload/receipt, mobile navigation and layout passed.",
  );
} finally {
  await browser?.close();
  await new Promise((ok) => server.close(ok));
}

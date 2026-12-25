// Opens the production build in dist-free on a phone-size screen, before it is uploaded.
// Nothing leaves this computer: calls to the shop's server go to a stand-in with made-up data,
// and every other address is blocked. It never prints a setting.
import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { loadEnv } from "vite";
import { fakeSupabase } from "../tests/support/fake-supabase.mjs";
import { runAll, serve } from "../tests/support/site.mjs";

const root = resolve("dist-free"),
  env = loadEnv("production", process.cwd(), "VITE_"),
  names = await readdir(root, { recursive: true }).catch(() => {
    throw Error("There is no dist-free folder. Run this first: npm run build:free");
  }),
  site = await serve(root),
  shop = await fakeSupabase(),
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
async function phone(width, height) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }),
    other = [],
    errors = [];
  await ctx.route("**/*", async (route) => {
    const url = route.request().url();
    if (url.startsWith(site.address)) return route.continue();
    if (url.startsWith(env.VITE_SUPABASE_URL)) {
      const answer = await route.fetch({ url: url.replace(env.VITE_SUPABASE_URL, shop.url) }).catch(() => null);
      return answer ? route.fulfill({ response: answer }) : route.abort();
    }
    other.push(new URL(url).hostname);
    return route.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(site.address);
  const fits = async (what) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(wide <= 0, `${what} is ${wide} px too wide at ${width} px`);
  };
  return { ctx, page, other, errors, fits };
}
const checks = {
  "the files are complete, small, and hold only the public key": async () => {
    for (const name of ["index.html", "sw.js", "manifest.webmanifest", "visagam-logo.png", "icon-192.png", "icon-512.png"])
      assert(names.includes(name), name + " is missing");
    assert(!names.some((n) => /\.map$|\.env|backup.*json/i.test(n)), "a file that should not be uploaded is there");
    let total = 0,
      text = "";
    for (const name of names) {
      const file = resolve(root, name),
        info = await stat(file);
      if (!info.isFile()) continue;
      total += info.size;
      text += await readFile(file, "latin1");
    }
    console.log(`      ${Math.round(total / 1024)} KB in all`);
    assert(total < 1500 * 1024, "too large");
    assert(text.includes(env.VITE_SUPABASE_URL) && text.includes(env.VITE_SUPABASE_PUBLISHABLE_KEY), "the build has no shop settings");
    for (const [what, secret] of Object.entries({
      "a secret key": /sb_secret_\w|service_role["']?\s*[:=]\s*["']ey/, "a private key": /BEGIN [A-Z ]*PRIVATE KEY/, "a database address": /postgres(ql)?:\/\/\w+:/, "Firebase": /firebase/i,
    }))
      assert(!secret.test(text), what + " is in the build");
  },
  "a new phone signs in, is approved, bills, and opens again with no signal": async () => {
    const who = shop.addUser("cashier@example.test", { role: "cashier" }, null),
      owner = shop.addUser("owner@example.test", { role: "owner" });
    shop.put("settings", "shop", { scope: "Pilot", stage: "2" });
    await shop.post(owner, "material", { material: "Sand", unit: "unit", rate: 100000 });
    const { page, ctx, other, errors, fits } = await phone(360, 740);
    await page.getByText("உள்நுழைவு").first().waitFor();
    await fits("The sign-in page");
    await page.getByLabel("Email").fill("cashier@example.test");
    await page.getByLabel("Password").fill("practice-only");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByText("Not signed in to the shop yet").waitFor();
    await page.getByText("This sign-in or phone is not approved").waitFor();
    await fits("The approval page");
    who.device = await page.evaluate((uid) => localStorage.getItem("visagam-device-" + uid), who.uid);
    shop.approve(who.uid, who.device);
    await page.getByRole("button", { name: "Check access" }).click();
    await page.getByRole("heading", { name: "Daily overview" }).waitFor();
    const dialog = page.getByRole("dialog"),
      box = (label) => dialog.locator("label").filter({ has: page.locator("span").getByText(label, { exact: true }) }).locator("input");
    await page.getByRole("button", { name: "New bill" }).first().click();
    await dialog.getByPlaceholder("Type a name or choose a saved customer").fill("Phone buyer");
    await box("Delivery site").fill("Lake Road");
    await box("Quantity").fill("2");
    await dialog.getByRole("button", { name: "Pay later", exact: true }).click();
    await box("Customer’s phone number").fill("9876500001");
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.locator(".saved-panel").waitFor();
    assert.equal(Object.values(shop.table("loads"))[0].bill, "VB-000001");
    // Every page of the menu, in both languages.
    for (const language of ["English", "தமிழ்"]) {
      // The button shows the other language.
      if (language !== "English") await page.getByRole("button", { name: language, exact: true }).click();
      const count = await page.locator(".sidebar nav button").count();
      assert(count >= 5, "the menu has its pages");
      for (let n = 0; n < count; n++) {
        await page.locator(".mobile-toggle").click();
        await page.locator(".sidebar nav button").nth(n).click();
        await fits(`Page ${n + 1} (${language})`);
      }
    }
    await page.evaluate(() => navigator.serviceWorker.ready);
    await ctx.setOffline(true);
    await page.reload();
    await page.locator(".sidebar").waitFor({ state: "attached" });
    await page.getByRole("button", { name: "English", exact: true }).click();
    await page.getByRole("heading", { name: "Daily overview" }).waitFor();
    await page.screenshot({ path: "artifacts/release-phone.png" });
    assert.deepEqual([errors, other], [[], []], "no error, and no other address is asked");
  },
};
await runAll(checks, async () => {
  await browser.close();
  await Promise.all([site.close(), shop.close()]);
});

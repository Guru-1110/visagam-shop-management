// Checks the owner's, cashier's and driver's screens in the shared app.
import assert from "node:assert/strict";
import { businessDay } from "../functions/ledger.js";
import { phone, runChecks, setup, shop } from "../tests/support/shop-app.mjs";

const people = {};
await setup("vehicle", { vehicle: "Tractor 1", kind: "Tractor", ownership: "Owned" });
await setup("material", { material: "Sand", unit: "unit", rate: 100000 });
await setup("worker", { worker: "Loadman", basis: "Day", rate: 80000 });
// The checks run at the same time, so each one that adds up dues has its own customer.
for (const customer of ["Buyer", "Second buyer"])
  await setup("customer", { customer, limit: 10000000 });
for (const [key, name, role] of [["kumar", "Kumar", "driver"], ["ravi", "", "driver"]])
  people[key] = shop.addUser(key + "-old@example.test", { role, ...(name && { name }) });

async function person(name, role) {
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
      await page.getByRole("button", { name: /Open navigation/ }).click();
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
const last = (table) => Object.values(shop.table(table)).at(-1);

const checks = {
  "names replace codes on every screen, in English and Tamil": async () => {
    const o = await person("appa", "owner"),
      { page, dialog, who } = o;
    await setup("book", { book: "BK-appa", collector: who.uid, start: 1, end: 9 });
    await setup("book", { book: "BK-kumar", collector: people.kumar.uid, start: 1, end: 9 });
    const cash = { customer: "Buyer", mode: "Cash", amount: 5000, serial: 1 };
    await setup("assignCollector", { customer: "Buyer", collector: people.kumar.uid });
    assert.equal((await shop.post(people.kumar, "receipt", { ...cash, book: "BK-kumar" })).status, 200);
    await o.go("Shop settings");
    const access = async (kind, who, name) => {
      await page.getByRole("button", { name: "Manage access" }).click();
      await dialog.getByLabel("Set up").selectOption(kind);
      await dialog.locator("select").nth(1).selectOption(who);
      await dialog.getByLabel("Name", { exact: true }).fill(name);
      await dialog.getByRole("button", { name: "Save access" }).click();
      await dialog.waitFor({ state: "hidden" });
    };
    await o.tab("Staff");
    await page.getByRole("cell", { name: "Driver " + people.ravi.uid.slice(0, 4) }).waitFor();
    await access("member", who.uid, "Appa");
    await access("device", who.device, "Counter computer");
    await access("member", people.ravi.uid, "Ravi");
    assert.equal(shop.table("members")[who.uid].role, "owner");
    assert.equal(shop.table("members")[people.ravi.uid].role, "driver");
    const codes = [who, people.kumar, people.ravi].flatMap((x) => [x.uid, x.device]);
    const pages = page.locator(".sidebar nav button, .nav-end > button");
    const seen = [];
    for (const language of ["en", "ta"]) {
      for (let n = 0; n < (await pages.count()); n++) {
        await page.locator(".mobile-toggle").click();
        await pages.nth(n).click();
        const tabs = page.locator(".tabs button");
        for (let k = 0; k < Math.max(1, await tabs.count()); k++) {
          if (await tabs.count()) await tabs.nth(k).click();
          const text = await page.locator("body").innerText();
          seen.push(text);
          for (const code of codes) assert(!text.includes(code), "code shown on page " + n + ", tab " + k);
        }
      }
      if (language === "en") await page.getByRole("button", { name: "தமிழ்" }).click();
    }
    const all = seen.join("\n");
    for (const name of ["Appa", "Kumar", "Ravi", "Counter computer"]) assert(all.includes(name), name);
    assert.deepEqual(o.errors, []);
  },
  "dispatch offers staff drivers and an outside driver, and a driver sees only their own trip": async () => {
    const o = await person("dispatcher", "owner"),
      d = await person("driver", "driver");
    shop.put("members", d.who.uid, { role: "driver", active: true, name: "Selvam" });
    await o.page.reload();
    await o.page.getByRole("heading", { name: "Daily overview" }).waitFor();
    await o.page.evaluate(() => window.dispatchEvent(new Event("online")));
    const trip = async (ref, driver, extra) => {
      await o.go("Dispatch & stock");
      await o.act("Dispatch load");
      await o.choose("Route", "Quarry → godown");
      if (ref === "D1") {
        assert.deepEqual((await o.options("Driver")).filter((x) => /Select|Selvam|Outside/.test(x)), ["Select", "Selvam", "Outside driver"]);
        assert.equal(await o.box("Driver").inputValue(), "", "no driver chosen for you");
      }
      await o.fill("Reference", ref);
      await o.choose("Driver", { label: driver });
      await o.fill("Quantity", "2");
      await extra?.();
      await o.save();
    };
    await trip("D1", "Selvam", async () => {
      await o.choose("Supplier", { label: "Add new supplier" });
      await o.fill("New supplier’s name", "Blue Quarry");
    });
    await trip("D2", "Outside driver", async () => {
      await o.fill("Outside driver’s name", "Raju");
      await o.choose("Supplier", "Blue Quarry");
    });
    await o.page.getByText("Raju (outside)").waitFor();
    assert.deepEqual(Object.keys(shop.table("suppliers")), ["Blue Quarry"]);
    await d.page.evaluate(() => window.dispatchEvent(new Event("online")));
    await d.go("Dispatch & stock");
    await d.page.getByRole("cell", { name: "D1", exact: true }).waitFor();
    assert.equal(await d.page.getByRole("cell", { name: "D2", exact: true }).count(), 0);
    assert.deepEqual([...o.errors, ...d.errors], []);
  },
  "a cashier pays a worker from the list; an old entry with an unknown name is entered again": async () => {
    const c = await person("till", "cashier"),
      o = await person("reviewer", "owner");
    await c.go("Collections");
    await c.act("Record payout");
    assert.deepEqual(await c.options("Payee or account"), ["Select", "Loadman"]);
    assert.equal(await c.box("Payee or account").inputValue(), "", "no worker chosen for you");
    await c.choose("Payee or account", "Loadman");
    await c.fill("Amount (₹)", "300");
    await c.save();
    assert.equal(last("payouts").subject, "Loadman");
    await c.act("Record payout");
    await c.choose("Category", "Supplier");
    assert(!(await c.options("Payee or account")).includes("Add new supplier"));
    await c.dialog.getByRole("button", { name: "Cancel" }).click();
    const old = await shop.post(c.who, "payout", { kind: "Wages", subject: "Lodman", amount: 45000 }, { offline: true });
    assert.equal(old.body.status, "review");
    await o.page.evaluate(() => window.dispatchEvent(new Event("online")));
    await o.go("Daily close");
    await o.tab("Review list");
    await o.page.getByRole("cell", { name: "Choose a worker from the list" }).waitFor();
    await o.page.getByRole("button", { name: "View details " + old.id }).click();
    await o.dialog.getByRole("button", { name: "Enter again with the right name" }).click();
    assert.equal(await o.box("Amount (₹)").inputValue(), "450");
    await o.choose("Payee or account", "Loadman");
    await o.save();
    assert.equal(last("payouts").amount, 45000);
    assert.equal(shop.table("workers").Loadman.due, -75000);
    assert.deepEqual([...c.errors, ...o.errors], []);
  },
  "the owner cancels bills: from the bill itself, and after a dispatched load comes back": async () => {
    const o = await person("canceller", "owner"),
      { page, dialog } = o;
    const status = (bill, text) =>
      page.locator("tbody tr").filter({ hasText: bill }).getByText(text, { exact: true }).waitFor();
    const refresh = () => page.evaluate(() => window.dispatchEvent(new Event("online")));
    const metric = async (label) =>
      page.locator(".metric").filter({ hasText: label }).locator("strong").innerText();
    await setup("adjust", { material: "Sand", quantity: 9000, reason: "Count" });
    const sale = (load, bill) =>
      setup("sale", {
        load, bill, customer: "Second buyer", site: "Site", material: "Sand", unit: "unit",
        quantity: 2000, rate: 100000, dueDate: businessDay(),
      });
    await sale("L1", "B1");
    await sale("L2", "B1");
    await sale("L3", "B3");
    await setup("trip", {
      ref: "S3", route: "Godown → customer", vehicle: "Tractor 1", outsideDriver: "Mani",
      material: "Sand", quantity: 2000, load: "L3",
    });
    await refresh();
    await page.locator(".metric").getByText("₹6,000").first().waitFor();
    await o.go("Sales & bills");
    await page.getByRole("button", { name: "View details L2" }).click();
    await dialog.getByRole("button", { name: "Cancel bill" }).click();
    await o.fits("Cancel bill");
    await o.fill("Reason", "Wrong customer");
    await o.save();
    await status("L1", "Cancelled");
    await status("L2", "Cancelled");
    assert.deepEqual(["L1", "L2", "L3"].map((x) => shop.table("loads")[x].due), [0, 0, 200000]);
    await page.getByRole("button", { name: "View details L2" }).click();
    await dialog.getByText("CANCELLED").waitFor();
    assert.equal(await dialog.getByRole("button", { name: "Cancel bill" }).count(), 0);
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await o.go("Overview");
    assert.equal(await metric("Sales today"), "₹2,000");
    // The load is out, so its stock must come back first. The message is in Tamil.
    await o.go("Sales & bills");
    await page.getByRole("button", { name: "தமிழ்" }).click();
    await page.getByRole("button", { name: "விவரம் L3" }).click();
    await dialog.getByRole("button", { name: "பில்லை ரத்து செய்" }).click();
    await o.fill("காரணம்", "தவறு");
    await dialog.getByRole("button", { name: "சேமி" }).click();
    await dialog.getByText("முதலில் திரும்பிய சரக்கை இந்த பில்லின் லோடுக்குப் பதிவு செய்யவும்").waitFor();
    await dialog.getByRole("button", { name: "ரத்து", exact: true }).click();
    await page.getByRole("button", { name: "English" }).click();
    await o.go("Dispatch & stock");
    await o.act("Receive returned stock");
    await o.choose("Material", "Sand");
    await o.fill("Quantity", "2");
    await o.choose("Returned from load · optional", "L3");
    await o.fill("Reason", "Customer refused");
    await o.save();
    assert.equal(shop.table("stock").Sand.quantity, 9000);
    await o.go("Sales & bills");
    await o.act("Cancel bill");
    await o.choose("Bill", "L3");
    await o.fill("Reason", "Customer refused");
    await o.save();
    await status("L3", "Cancelled");
    await o.go("Overview");
    assert.equal(await metric("Sales today"), "₹0");
    assert.deepEqual(o.errors, []);
  },
  "the owner reverses a receipt from a closed day without counting the shortage twice": async () => {
    const o = await person("reverser", "owner"),
      { page, dialog } = o,
      yesterday = businessDay(new Date(Date.now() - 86400000));
    // ₹5,000 was typed for ₹500, and that day closed ₹4,500 short.
    shop.put("days", yesterday, { status: "final", counted: 50000, expected: 500000, variance: -450000 });
    const wrong = {
      customer: "Buyer", amount: 500000, available: 500000, target: "", allocations: {}, mode: "Cash",
      verified: true, book: "OLD", collector: o.who.uid, seq: 1, bankRef: "",
    };
    shop.put("receipts", "wrong-one", { ...wrong, serial: 7, day: yesterday });
    await setup("book", { book: "BK-rev", collector: o.who.uid, start: 1, end: 9 });
    const today = await shop.post(o.who, "receipt", { customer: "Buyer", amount: 10000, mode: "Cash", book: "BK-rev", serial: 1 });
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await o.go("Collections");
    // A receipt from today has no close to correct for.
    await page.getByRole("button", { name: "View details " + today.id }).click();
    await dialog.getByRole("button", { name: "Reverse receipt" }).click();
    const missing = "Missing cash already recorded at a day close (₹) · optional";
    assert.equal(await dialog.getByText("already recorded at a day close").count(), 0);
    await o.choose("Receipt", "wrong-one");
    await o.fill(missing, "4500");
    await o.fill("Reason", "Extra zero");
    const before = shop.table("funds").drawer.balance;
    await o.save();
    assert.equal(shop.table("funds").drawer.balance, before - 50000);
    assert.equal(shop.table("receipts")["wrong-one"].closedShort, 450000);
    assert.equal(shop.table("receipts")[today.id].reversed, undefined);
    await page.locator("tbody tr").filter({ hasText: "OLD-7" }).getByText("Reversed").waitFor();
    await page.getByRole("button", { name: "View details wrong-one" }).click();
    await dialog.getByText("REVERSED").waitFor();
    assert.deepEqual(o.errors, []);
  },
};
await runChecks(checks);

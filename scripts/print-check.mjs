// Prints bills and receipts at every size, in English and Tamil, and saves the PDFs in
// artifacts/print. All names, numbers and the address are made up.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { businessDay } from "../functions/ledger.js";
import { owner, person, runChecks, setup, shop } from "../tests/support/shop-app.mjs";

const folder = "artifacts/print";
await mkdir(folder, { recursive: true });
const day = (n) => businessDay(new Date(Date.now() + n * 86400000));
const sizes = ["80 mm", "58 mm", "A4", "A5"],
  widths = { "80 mm": 80, "58 mm": 58, A4: 210, A5: 148 };
const items = [
  ["20 mm blue metal jelly for concrete, machine crushed and washed", "unit", 465000, 12500],
  ["Portland Pozzolana Cement 53 grade, 50 kg bag", "bag", 39000, 120000],
  ["எம்-சாண்ட் கட்டுமான மணல் (பூச்சு வேலைக்கு இரண்டு முறை சலித்தது)", "unit", 520000, 3000],
  ["செங்கல் முதல் தரம் சூளையில் சுட்டது", "piece", 850, 10000000],
  ["TMT steel bar 12 mm Fe 550D", "piece", 78000, 45000],
];
const buyer = {
  en: "Sri Meenakshi Sundareswarar Construction and Interior Decorators Private Limited",
  ta: "ஸ்ரீ மீனாட்சி சுந்தரேஸ்வரர் கட்டுமானம் மற்றும் உள் அலங்கார நிறுவனம், பரமக்குடி",
};
const site = {
  en: "Plot 14, Lake View Extension, opposite the Government Higher Secondary School",
  ta: "மனை எண் 14, ஏரிக்கரை விரிவாக்கம், அரசு மேல்நிலைப் பள்ளி எதிரில்",
};
// The owner is asked about credit here, so a waiting bill can be checked too.
await setup("policy", { scope: "Pilot", stage: "2", askOwner: true });
for (const [material, unit, rate] of items) await setup("material", { material, unit, rate });
for (const customer of [buyer.en, buyer.ta, "Senthil Builders"])
  await setup("customer", { customer, limit: 10 ** 11, phone: "9000000000" });
await setup("book", { book: "PR", collector: owner.uid, start: 1, end: 400 });
let serial = 0;
const post = async (type, p) => {
  const r = await shop.post(owner, type, p, { format: 3 });
  assert.equal(r.status, 200, type + ": " + r.body.error);
  return r;
};
const paid = (amount) => ({ paid: amount, book: "PR", serial: ++serial });
// One bill with five items, partly paid.
async function fiveItems(lang, bill, customer = buyer[lang]) {
  await post("sale", {
    bill, customer, site: site[lang], dueDate: day(7), payLater: true,
    items: items.map(([material, unit, rate, quantity], i) => ({ load: bill + "-" + i, material, unit, rate, quantity })),
    delivery: 150000, tax: 247500, ...paid(2500000),
  });
}
const tag = (size) => size.replace(" ", "").toLowerCase();
for (const lang of ["en", "ta"])
  for (const size of sizes) {
    await fiveItems(lang, `VB-${lang}-${tag(size)}`);
    await post("receipt", {
      customer: buyer[lang], mode: "Bank", amount: 1234550, book: "PR", serial: ++serial,
      bankRef: `NEFT-UTIB-2026-${lang}-${tag(size)}`, target: `VB-${lang}-${tag(size)}-1`,
    });
  }
// Another customer, because the money of a cancelled bill pays that customer's other bills.
for (const bill of ["VB-CANCEL", "VB-TWICE"]) await fiveItems("en", bill, "Senthil Builders");
await post("cancelBill", { ref: "VB-CANCEL-0", reason: "Wrong items" });
await post("sale", {
  bill: "VB-UPI", load: "VB-UPI", customer: "Valli Homes", newCustomer: true, site: "North Street",
  material: items[1][0], unit: "bag", rate: 39000, quantity: 10000, dueDate: day(7),
  digital: 390000, digitalMode: "UPI", bankRef: "UPI-1", book: "PR", digitalSerial: ++serial,
});

// A customer with an old balance, a bill, cash, and UPI money that is not verified.
await setup("customer", { customer: "Statement buyer", limit: 10 ** 11, phone: "9000000000" });
await post("opening", {
  kind: "Customer due", ref: "OLD-ST", subject: "Statement buyer", amount: 100000, dueDate: day(3), ownerSign: "x", accountant: "y",
});
await post("sale", {
  bill: "VB-ST", load: "VB-ST", customer: "Statement buyer", site: "North Street", payLater: true,
  material: items[1][0], unit: "bag", rate: 39000, quantity: 100000, dueDate: day(7), ...paid(500000),
});
await post("receipt", {
  customer: "Statement buyer", mode: "UPI", amount: 200050, bankRef: "7788", book: "PR", serial: ++serial, target: "VB-ST",
});

// Notes each print instead of opening Chrome's print window.
const watchPrints = (page) =>
  page.evaluate(() => {
    window.prints = [];
    window.print = () => {
      const sheet = document.querySelector(".paper");
      window.prints.push({
        text: sheet.innerText,
        size: sheet.className,
        page: [...document.head.querySelectorAll("style")].map((s) => s.textContent).find((x) => x.startsWith("@page")),
      });
      if (window.finishPrints) dispatchEvent(new Event("afterprint"));
    };
  });
async function printer(name, role, ta) {
  const p = await person(name, role);
  if (ta) await p.page.getByRole("button", { name: "தமிழ்" }).click();
  const { page, dialog } = p;
  await watchPrints(page);
  p.printed = async (n) => {
    await page.waitForFunction((n) => window.prints.length >= n, n);
    return page.evaluate((n) => window.prints[n - 1], n);
  };
  p.pdf = async (file, size) => {
    const before = await page.evaluate(() => window.prints.length);
    await dialog.locator(".paper-size select").selectOption(size);
    await dialog.locator(".modal-foot .primary").click();
    const { text } = await p.printed(before + 1);
    await page.emulateMedia({ media: "print" });
    const wrong = await page.evaluate(() => {
      const sheet = document.querySelector(".paper"),
        style = getComputedStyle(sheet),
        box = sheet.getBoundingClientRect(),
        left = box.left + parseFloat(style.paddingLeft) - 0.6,
        right = box.right - parseFloat(style.paddingRight) + 0.6,
        found = [];
      for (const x of sheet.querySelectorAll("*")) {
        if (!x.getClientRects().length) continue;
        const name = x.tagName + " " + x.textContent.slice(0, 30),
          css = getComputedStyle(x),
          range = document.createRange();
        range.selectNodeContents(x);
        for (const r of [x.getBoundingClientRect(), ...range.getClientRects()])
          if (r.width && (r.left < left || r.right > right)) found.push("cut off: " + name);
        if (css.color !== "rgb(0, 0, 0)") found.push("not black: " + name);
        if (!/rgba\(0, 0, 0, 0\)|rgb\(255, 255, 255\)/.test(css.backgroundColor)) found.push("background: " + name);
        for (const side of ["Top", "Right", "Bottom", "Left"])
          if (parseFloat(css[`border${side}Width`]) && css[`border${side}Color`] !== "rgb(0, 0, 0)")
            found.push("border: " + name);
      }
      // An amount or a word must stay on one line. "₹12,34" and "5.50" would be read wrongly.
      const texts = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const node = texts.currentNode;
        for (const m of node.data.matchAll(/\S+/g)) {
          if (m[0].includes("-") || !node.parentElement.getClientRects().length) continue;
          const range = document.createRange();
          range.setStart(node, m.index);
          range.setEnd(node, m.index + m[0].length);
          const tops = [...range.getClientRects()].filter((r) => r.width).map((r) => Math.round(r.top));
          if (Math.max(...tops) - Math.min(...tops) > 4) found.push("split: " + m[0]);
        }
      }
      return [...new Set(found)];
    });
    await page.emulateMedia({ media: null });
    assert.deepEqual(wrong, [], file);
    const path = `${folder}/${file}.pdf`;
    await page.pdf({ path, preferCSSPageSize: true });
    const raw = await readFile(path, "latin1"),
      pages = raw.match(/\/Type\s*\/Page\b/g).length,
      [, , w, h] = raw.match(/\/MediaBox\s*\[([^\]]+)\]/)[1].trim().split(/\s+/).map((x) => (Number(x) * 25.4) / 72);
    assert(Math.abs(w - widths[size]) < 1, `${file}: ${w} mm wide`);
    assert.equal(pages, 1, file + ": pages");
    return { text, height: h };
  };
  p.open = async (text, tab) => {
    await page.locator("input[aria-label='Search records']").fill(text);
    await page.locator("tbody tr").first().locator(".row-detail").click();
    await dialog.locator(".paper").waitFor();
  };
  p.close = () => dialog.locator(".modal-title .icon-button").click();
  p.menu = async (i) => {
    await page.locator(".mobile-toggle").click();
    await page.locator(".sidebar nav button").nth(i).click();
  };
  return p;
}
const allSizes = (lang) => async () => {
  const p = await printer("print-" + lang, "owner", lang === "ta"),
    word = lang === "ta"
      ? { total: "பில் மொத்தம்", paid: "செலுத்தியது", due: "நிலுவை", date: "கெடு தேதி", duplicate: "நகல்", receipt: "பண ரசீது", unverified: "பணம் சரிபார்க்கப்படவில்லை" }
      : { total: "Bill total", paid: "Paid", due: "Balance due", date: "Due date", duplicate: "DUPLICATE", receipt: "Payment receipt", unverified: "Payment not verified" };
  await p.menu(1);
  for (const size of sizes) {
    const bill = `VB-${lang}-${tag(size)}`;
    await p.open(bill);
    const { text, height } = await p.pdf(`bill-${tag(size)}-${lang}`, size),
      flat = text.replace(/\s+/g, " ");
    for (const part of [
      "Visagam Building Materials", "12 Sample Street", "90000 00000", "GSTIN 33TESTONLY0000Z", bill,
      buyer[lang], site[lang], ...items.map((x) => x[0]), "₹390", "10,000 ", word.total, word.paid, "₹25,000", word.due, word.date,
    ])
      assert(flat.includes(part), `${bill}: ${part} is missing in ${flat}`);
    assert.match(flat, /\d{1,2}:\d{2}/, "time");
    const places = items.map((x) => flat.indexOf(x[0]));
    assert.deepEqual(places, [...places].sort((a, b) => a - b), "items in the order they were typed");
    assert(!flat.includes(word.duplicate), "the first print is not a duplicate");
    if (widths[size] < 100) assert(height < 330, `${bill}: ${height} mm`);
    await p.close();
  }
  await p.menu(2);
  for (const size of sizes) {
    await p.open(`NEFT-UTIB-2026-${lang}-${tag(size)}`);
    const { text, height } = await p.pdf(`receipt-${tag(size)}-${lang}`, size);
    for (const part of [word.receipt, buyer[lang], "₹12,345.50", `VB-${lang}-${tag(size)}`, word.unverified])
      assert(text.replace(/\s+/g, " ").includes(part), `receipt ${size}: ${part}`);
    if (widths[size] < 100) assert(height < 130, `receipt ${size}: ${height} mm`);
    await p.close();
  }
  assert.deepEqual(p.errors, []);
};
const statements = (lang) => async () => {
  const p = await printer("statement-" + lang, "owner", lang === "ta"),
    ta = lang === "ta";
  await p.menu(1);
  await p.tab(ta ? "வாடிக்கையாளர்கள்" : "Customers");
  await p.open("Statement buyer");
  for (const size of sizes) {
    const { text } = await p.pdf(`statement-${tag(size)}-${lang}`, size),
      flat = text.replace(/\s+/g, " ");
    // Each line has its amount and the balance after it.
    for (const part of [
      ta ? "பழைய நிலுவை · OLD-ST" : "Old balance · OLD-ST", "+₹1,000 ₹1,000", "+₹39,000 ₹40,000", "−₹5,000 ₹35,000",
      ta ? "யூபிஐ 7788 ₹2,000.50 · சரிபார்ப்பில் உள்ளது" : "UPI 7788 ₹2,000.50 · being verified",
      ta ? "நிலுவை ₹35,000" : "Balance due ₹35,000",
      ta ? "இன்னும் கழிக்கவில்லை₹2,000.50" : "not counted as paid₹2,000.50",
    ])
      assert(flat.includes(part), `${size}: ${part} is missing in ${flat}`);
    assert(!/DUPLICATE|நகல்/.test(flat), "a statement has no duplicate mark");
    if (ta) assert(!/[A-Za-z]{3}/.test(flat.replace(/Visagam Building Materials|Sample|Street|Bus|Stand|Road|Town|GSTIN \S+|Statement buyer|Portland.*?bag|OLD-ST|VB-ST/g, "")), flat);
  }
  // From a later date there is only the balance brought forward.
  await p.dialog.locator(".statement-from input").fill(day(0));
  assert.match((await p.dialog.locator(".paper").innerText()).replace(/\s+/g, " "), ta ? /முந்தைய நிலுவை[^]*₹0/ : /Balance before[^]*₹0/);
  assert.equal(await p.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(p.errors, []);
};
const checks = {
  "customer statement with a running balance, at 80 mm, 58 mm, A4 and A5 in English": statements("en"),
  "customer statement with a running balance, at 80 mm, 58 mm, A4 and A5 in Tamil": statements("ta"),
  "bills and receipts at 80 mm, 58 mm, A4 and A5 in English": allSizes("en"),
  "bills and receipts at 80 mm, 58 mm, A4 and A5 in Tamil": allSizes("ta"),
  "marks: not verified, cancelled, and duplicate on every later print": async () => {
    const p = await printer("marks", "owner");
    await p.menu(1);
    await p.open("VB-UPI");
    assert.match((await p.pdf("mark-not-verified-80mm", "80 mm")).text, /Payment not verified\. Do not deliver yet/);
    await p.close();
    await p.open("VB-CANCEL");
    assert.match((await p.pdf("mark-cancelled-80mm", "80 mm")).text, /CANCELLED/);
    await p.close();
    await p.open("VB-TWICE");
    // Printing from Chrome's own menu is not noted, so it can never look like the original.
    await p.page.evaluate(() => dispatchEvent(new Event("beforeprint")));
    await p.dialog.getByText("DUPLICATE").waitFor();
    await p.page.evaluate(() => dispatchEvent(new Event("afterprint")));
    await p.dialog.getByText("DUPLICATE").waitFor({ state: "detached" });
    assert(!/DUPLICATE/.test((await p.pdf("first-print-80mm", "80 mm")).text));
    assert.match((await p.pdf("mark-duplicate-80mm", "80 mm")).text, /DUPLICATE/);
    // Another phone knows about it too.
    await p.page.waitForFunction(() => !/awaiting sync/.test(document.body.innerText));
    assert.equal(shop.table("loads")["VB-TWICE-4"].printed, 2);
    const other = await printer("marks-2", "cashier");
    await other.menu(1);
    await other.open("VB-TWICE");
    await other.dialog.getByText("DUPLICATE").waitFor();
    assert.deepEqual([...p.errors, ...other.errors], []);
  },
  "after saving: a large Print button, one tap, at the size the owner chose": async () => {
    const p = await printer("counter", "cashier"),
      { page, dialog } = p,
      panel = page.locator(".saved-panel");
    await setup("book", { book: "CC", collector: p.who.uid, forDevice: p.who.device, start: 1, end: 50 });
    await p.refresh();
    await watchPrints(page);
    await page.evaluate(() => (window.finishPrints = true));
    const bill = async (customer, press) => {
      await page.getByRole("button", { name: "New bill" }).first().click();
      await dialog.getByPlaceholder("Type a name or choose a saved customer").fill(customer);
      await p.fill("Delivery site", "Lake Road");
      await dialog.getByRole("button", { name: press, exact: true }).click();
    };
    const save = async (name = "Save entry") => {
      await dialog.getByRole("button", { name }).click();
      await dialog.waitFor({ state: "hidden" });
    };
    await bill("Walk-in buyer", "Paid in full · Cash");
    await save();
    const button = panel.getByRole("button", { name: "Print", exact: true });
    await button.waitFor();
    assert((await button.boundingBox()).height >= 56);
    // The counter computer can print with Enter alone.
    await page.waitForFunction(() => document.activeElement?.classList.contains("print-now"));
    await page.keyboard.press("Enter");
    const first = await p.printed(1);
    assert.match(first.size, /paper-80/);
    assert.match(first.page, /size: 80mm \d+mm; margin: 0/);
    assert(!/DUPLICATE/.test(first.text) && /Walk-in buyer/.test(first.text));
    await dialog.waitFor({ state: "hidden" });
    await button.click();
    assert.match((await p.printed(2)).text, /DUPLICATE/);
    await dialog.waitFor({ state: "hidden" });

    // A waiting bill has no bill to print, only the receipt for the money taken.
    await bill("Credit buyer", "Pay later");
    await p.fill("Cash received now (₹) · optional", "100");
    await p.fill("Customer’s phone number", "9876500001");
    await save("Send for approval");
    await panel.getByRole("button", { name: "Print receipt" }).waitFor();
    assert.equal(await button.count(), 0);
    await panel.getByRole("button", { name: "Print receipt" }).click();
    const slip = await p.printed(3);
    assert.match(slip.text, /Payment receipt/);
    assert.match(slip.text, /a bill waiting for approval/);
    await dialog.waitFor({ state: "hidden" });
    await p.go("Sales & bills");
    await p.tab("Owner approval");
    await page.locator("tbody tr").filter({ hasText: "Credit buyer" }).locator(".row-detail").click();
    assert.equal(await dialog.getByRole("button", { name: /Print/ }).count(), 0);
    await p.close();

    // The owner changes the size, and a payment taken with no signal still gets its receipt.
    await setup("policy", { scope: "Pilot", stage: "2", printSize: "58 mm" });
    await p.refresh();
    await watchPrints(page);
    await page.evaluate(() => (window.finishPrints = true));
    await p.ctx.setOffline(true);
    await page.locator(".content").getByRole("button", { name: "Record payment" }).first().click();
    await p.fill("Amount (₹)", "250");
    await save();
    await button.click();
    const offline = await p.printed(1);
    assert.match(offline.size, /paper-58/);
    assert.match(offline.text, /₹250/);
    await p.ctx.setOffline(false);
    await page.waitForFunction(() => !/awaiting sync/.test(document.body.innerText));
    const saved = Object.values(shop.table("receipts")).find((r) => r.amount === 25000);
    assert.equal(saved.printed, 1);
    assert.deepEqual(p.errors, []);
  },
};
// With no signal the customer gets a slip that cannot be taken for the bill.
const slips = (lang) => async () => {
  const ta = lang === "ta",
    t = (en, tm) => (ta ? tm : en),
    p = await printer("slip-" + lang, "cashier", ta),
    { page, dialog } = p,
    book = "S" + lang.toUpperCase(),
    panel = page.locator(".saved-panel");
  await setup("book", { book, collector: p.who.uid, forDevice: p.who.device, start: 1, end: 50 });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForFunction(
    async (book) => {
      const db = await new Promise((ok) => (indexedDB.open("visagam-fresh-v1").onsuccess = (e) => ok(e.target.result)));
      const all = await new Promise((ok) => (db.transaction("workspaces").objectStore("workspaces").getAll().onsuccess = (e) => ok(e.target.result)));
      db.close();
      return all.some((x) => x.data?.books[book]);
    },
    book, { polling: 100 },
  );
  await p.ctx.setOffline(true);
  const item = (n, label) =>
    dialog.locator("fieldset").nth(n).locator("label").filter({ has: page.locator("span").getByText(label, { exact: true }) }).locator("select, input");
  await page.getByRole("button", { name: t("New bill", "புதிய பில்") }).first().click();
  await dialog.locator("input[list=list-customer]").fill(buyer[lang]);
  await p.fill(t("Delivery site", "கட்டுமான இடம்"), site[lang]);
  for (let i = 1; i < 5; i++) await dialog.getByRole("button", { name: t("Add item", "பொருள் சேர்") }).click();
  for (const [i, [material, , , quantity]] of items.entries()) {
    await item(i, t("Material", "பொருள்")).selectOption(material);
    await item(i, t("Quantity", "அளவு")).fill(String(quantity / 1000));
  }
  await dialog.getByRole("button", { name: t("Pay later", "பிறகு செலுத்துவார்") }).click();
  const optional = t(" · optional", " · விருப்பம்");
  await p.fill(t("Cash received now (₹)", "இப்போது பெற்ற பணம் (₹)") + optional, "5000");
  await p.fill(t("UPI or Bank received (₹)", "யூபிஐ / வங்கி மூலம் பெற்றது (₹)") + optional, "12345.5");
  await p.fill(t("UPI or bank reference · optional", "யூபிஐ / வங்கி எண் · விருப்பம்"), "OFFLINE-" + lang);
  await dialog.locator(".modal-foot .primary").click();
  await dialog.waitFor({ state: "hidden" });
  const button = panel.getByRole("button", { name: t("Print provisional slip", "தற்காலிக சீட்டை அச்சிடு") });
  await button.click();
  await dialog.locator(".paper").waitFor();
  const first = await p.printed(1);
  assert.match(first.size, /paper-80/);
  await p.close();
  // The slip can be printed later too, from the list of entries waiting on this phone.
  await page.locator(".notice").getByRole("button", { name: t("Review", "ஆய்வு"), exact: true }).click();
  await page.locator("tbody tr").first().locator(".row-detail").click();
  await dialog.getByRole("button", { name: t("Print provisional slip", "தற்காலிக சீட்டை அச்சிடு") }).click();
  await dialog.locator(".paper").waitFor();
  let code;
  for (const size of sizes) {
    const { text, height } = await p.pdf(`slip-${tag(size)}-${lang}`, size),
      flat = text.replace(/\s+/g, " ");
    for (const part of [
      t("Not a final bill", "இது இறுதி பில் அல்ல"), t("Provisional slip", "தற்காலிக சீட்டு"),
      t("Payment not verified. Do not deliver yet", "பணம் சரிபார்க்கப்படவில்லை. இன்னும் விநியோகிக்க வேண்டாம்"),
      buyer[lang], site[lang], ...items.map((x) => x[0]), "₹2,40,625", "₹5,000", "₹2,35,625", "₹12,345.50",
    ])
      assert(flat.includes(part), `slip ${size}: ${part} is missing in ${flat}`);
    assert(!/VB-|DUPLICATE|நகல்/.test(flat), "no bill number, and not a copy of a bill");
    code ??= await dialog.locator(".paper-facts .strong dd").first().textContent();
    assert.match(code, /^[0-9A-F]{6}$/);
    assert(flat.includes(code));
    if (widths[size] < 100) assert(height < 330, `slip ${size}: ${height} mm`);
  }
  await p.close();
  await p.ctx.setOffline(false);
  // The signal is back: the bill has its number and shows the same code.
  await panel.getByRole("button", { name: t("Print", "அச்சிடு"), exact: true }).click();
  await dialog.locator(".paper h2").getByText(/VB-\d{6}/).waitFor();
  assert(await dialog.locator(".paper").getByText(code, { exact: true }).isVisible(), "the bill shows the slip code");
  await p.printed(sizes.length + 2);
  await p.close();
  await p.menu(1);
  await p.open(code);
  await p.pdf(`slip-final-bill-80mm-${lang}`, "80 mm");
  const saved = Object.values(shop.table("loads")).filter((l) => l.slip === code);
  assert.equal(saved.length, 5);
  assert.equal(saved[0].printed > 0, true);
  assert.deepEqual(p.errors, []);
};
checks["provisional slip with no signal, and the same code on the final bill, in English"] = slips("en");
checks["provisional slip with no signal, and the same code on the final bill, in Tamil"] = slips("ta");
await runChecks(checks);

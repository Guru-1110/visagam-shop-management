// Checks the owner's Dues page and the WhatsApp messages in a real browser.
// Run: npm run check:dues (set CHROMIUM_PATH to Chrome). No request leaves this computer:
// the check answers https://wa.me itself.
import assert from "node:assert/strict";
import { businessDay } from "../functions/ledger.js";
import { owner, person, runChecks, setup, shop } from "../tests/support/shop-app.mjs";

const day = (n) => businessDay(new Date(Date.now() + n * 86400000));
const owes = async (customer, list, more = {}) => {
  await setup("customer", { customer, limit: 100000000, phone: "9876500000", lang: "English", ...more });
  for (const [i, [due, amount]] of list.entries())
    await setup("opening", {
      kind: "Customer due", ref: `${customer} ${i + 1}`, subject: customer, amount: amount * 100,
      dueDate: day(due), ownerSign: "x", accountant: "y",
    });
};
await setup("material", { material: "Sand", unit: "unit", rate: 100000 });
await setup("adjust", { material: "Sand", quantity: 900000, reason: "Count" });
await setup("book", { book: "OW", collector: owner.uid, start: 1, end: 300 });
let slip = 0;
const cash = (customer, rupees) =>
  setup("receipt", { customer, mode: "Cash", amount: rupees * 100, book: "OW", serial: ++slip });

// An owner's phone. WhatsApp links are caught here and never leave this computer.
async function ownerPhone(name) {
  const p = await person(name, "owner"),
    { page, dialog, ctx, who } = p,
    opened = [];
  await ctx.route(/wa\.me|whatsapp/, (r) => r.fulfill({ contentType: "text/html", body: "WhatsApp stand-in" }));
  await setup("book", { book: "B-" + name, collector: who.uid, forDevice: who.device, start: 1, end: 50 });
  await p.refresh();
  const text = () => dialog.locator(".message-text").innerText();
  return Object.assign(p, {
    opened,
    text,
    row: (customer) => page.locator(".remind-group li").filter({ hasText: customer }),
    line: (customer) => page.locator(".dues-table tbody tr").filter({ hasText: customer }),
    close: async () => {
      await dialog.locator(".modal-foot").getByRole("button", { name: "Close" }).click();
      await dialog.waitFor({ state: "hidden" });
    },
    // Shows the message from the button inside this part of the page.
    ask: async (where, label = "Send on WhatsApp") => {
      await where.getByRole("button", { name: label }).click();
      await dialog.locator(".message-text").waitFor();
      return text();
    },
    // Follows the link as a tap does, and returns the chat and the words WhatsApp gets.
    openChat: async (lang = "English") => {
      const tab = dialog.getByRole("tab", { name: lang === "Tamil" ? "தமிழ்" : "English" });
      await tab.click();
      assert.equal(await tab.getAttribute("aria-selected"), "true");
      const words = await text(),
        // Chrome can be slow to start a window on a busy computer. That is not the app's fault,
        // so the tap is checked first and the window gets more time. It must still open.
        opening = page.waitForEvent("popup", { timeout: 30000 });
      opening.catch(() => {});
      const link = dialog.getByRole("link", { name: "Send in " + lang });
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.equal(new URL(await link.getAttribute("href")).searchParams.get("text"), words);
      // Each link works even while the other tab is selected.
      await dialog.getByRole("tab", { name: lang === "Tamil" ? "English" : "தமிழ்" }).click();
      assert.notEqual(await text(), words);
      await link.click();
      await dialog.locator(".message-opened").waitFor();
      const stamp = dialog.locator(`time[data-language="${lang}"]`);
      assert.match(await stamp.innerText(), /\d{1,2}:\d\d/);
      assert.equal(await dialog.getByRole("link").count(), 2);
      const popup = await opening;
      await popup.waitForURL(/wa\.me/);
      const url = new URL(popup.url());
      await popup.close();
      assert.equal(url.searchParams.get("text"), words, "WhatsApp gets the words on the screen");
      return url.origin + url.pathname;
    },
  });
}
const until = async (test, what) => {
  for (let i = 0; i < 80; i++) {
    if (test()) return;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  assert.fail("Waited too long: " + what);
};

const checks = {
  "the Dues page: ageing, worst first, today's reminders, and a promise that only pauses them": async () => {
    await owes("Oldest", [[-95, 100], [-20, 50]]);
    await owes("Some days", [[-5, 9000]]);
    await owes("This day", [[0, 700], [1, 20]]);
    await owes("Next day", [[1, 800]]);
    await owes("Later", [[9, 600]]);
    await owes("Promised", [[-8, 400]]);
    await setup("promise", { customer: "Promised", date: day(2) });
    await cash("Some days", 1000);
    const o = await ownerPhone("dues-owner"),
      { page } = o;
    await o.go("Dues");
    const group = (id) => page.locator(".remind-group." + id + " li .text-btn").allTextContents();
    const mine = ["Oldest", "Some days", "This day", "Next day", "Later", "Promised"],
      only = (list) => list.filter((x) => mine.includes(x));
    assert.deepEqual(only(await group("overdue")), ["Oldest", "Some days"]);
    assert.deepEqual(only(await group("today")), ["This day"]);
    assert.deepEqual(only(await group("tomorrow")), ["Next day"]);
    assert.deepEqual(only(await page.locator(".dues-table tbody .row-key").allTextContents()), ["Oldest", "Some days", "Promised", "Next day", "This day", "Later"]);
    assert.deepEqual((await o.line("Oldest").locator("td").allTextContents()).slice(1, 7), ["₹150", "—", "₹50", "—", "—", "₹100"]);
    await o.line("Promised").getByText("Reminders paused").waitFor();
    assert.equal(await o.line("Promised").locator("td.late").textContent(), "₹400", "still overdue");
    assert.match(await o.line("Some days").innerText(), /₹1,000/, "the last payment");
    // A cashier has no Dues page and no WhatsApp button.
    const c = await person("dues-cashier", "cashier");
    await c.page.getByRole("button", { name: /Open navigation/ }).click();
    assert.equal(await c.page.locator(".sidebar").getByRole("button", { name: "Dues" }).count(), 0);
    await c.page.keyboard.press("Escape");
    await c.page.reload();
    await c.go("Sales & bills");
    await c.tab("Customers");
    await c.page.locator("tbody tr").filter({ hasText: "Oldest" }).locator(".row-detail").click();
    await c.dialog.getByText("Balance due").waitFor();
    assert.equal(await c.dialog.getByRole("button", { name: /WhatsApp/ }).count(), 0);
    assert.deepEqual([...o.errors, ...c.errors], []);
  },
  "a reminder: newest dues first, the right chat, and only 'Reminder opened' is recorded": async () => {
    await owes("Fresh dues", [[-3, 500], [4, 250]], { phone: "98765 43210" });
    const o = await ownerPhone("fresh-owner"),
      { page, dialog } = o;
    await o.go("Dues");
    await o.row("Fresh dues").getByText("₹500").waitFor();
    // A payment is taken on another phone. The message must already know it.
    await cash("Fresh dues", 200);
    await o.ask(o.row("Fresh dues"));
    await dialog.getByRole("link", { name: "Send in Tamil" }).waitFor();
    assert.equal(await dialog.getByRole("tab", { selected: true }).innerText(), "English");
    const words = await o.text();
    assert.match(words, /₹300 is past the due date/);
    assert.match(words, /Total remaining: ₹550/);
    assert.equal(await dialog.getByText("No connection to the shop.").count(), 0);
    const events = () => Object.values(shop.table("events"));
    // Other checks take money in this shop at the same time, so only this customer is compared.
    const money = () =>
      ["loads", "receipts"].flatMap((t) => Object.values(shop.table(t)).filter((x) => x.customer === "Fresh dues"))
        .map((x) => [x.id, x.total, x.due, x.amount, x.available]);
    const before = money();
    assert.equal(await o.openChat(), "https://wa.me/919876543210");
    await until(() => shop.table("customers")["Fresh dues"].reminded === day(0), "the reminder is recorded");
    assert.deepEqual(money(), before, "no money moved");
    assert.equal(events().filter((e) => e.type === "reminder" && e.p.customer === "Fresh dues").length, 1);
    // After posting, the queue is empty before the updated ledger reaches the phone.
    // Hold that response so a tick disappearing in the gap is caught reliably.
    let release, fetching = false;
    const held = new Promise((done) => { release = done; });
    await o.ctx.route(shop.url + "/functions/**", async (route) => {
      const req = route.request();
      if (req.method() === "POST" && req.postDataJSON().method === "workspace") {
        fetching = true;
        await held;
      }
      await route.continue();
    });
    try {
      assert.equal(await o.openChat("Tamil"), "https://wa.me/919876543210");
      await until(() => fetching, "the updated ledger is requested");
      assert.equal(await dialog.locator("time").count(), 2, "both ticks stay visible while syncing");
    } finally {
      release();
    }
    await until(() => events().some((e) => e.type === "reminder" && e.p.customer === "Fresh dues" && e.p.lang === "Tamil"), "Tamil is saved");
    assert.equal(shop.table("customers")["Fresh dues"].lang, "English");
    assert(!/\bsent\b(?!\.)/i.test((await dialog.innerText()).replace("cannot see if it was sent", "")), "never called sent");
    await o.close();
    await o.row("Fresh dues").getByText("Reminder opened").waitFor();
    await o.refresh();
    await o.go("Dues");
    await o.ask(o.row("Fresh dues"));
    await dialog.locator("time").nth(1).waitFor();
    assert.equal(await dialog.locator("time").count(), 2, "opening times survive a reload");
    await o.close();
    await o.go("Shop settings");
    const audit = page.locator("tbody tr").filter({ hasText: "Fresh dues" }).filter({ hasText: "Reminder opened" });
    await audit.first().waitFor();
    assert.equal(await audit.count(), 1, "one daily reminder");
    assert.match(await audit.innerText(), /தமிழ்/);
    assert.match(await audit.innerText(), /English/);
    assert.deepEqual(o.errors, []);
  },
  "a slow server: the message waits 10 seconds for the latest dues, then one tap opens WhatsApp at once": async () => {
    await owes("Slow line", [[-3, 800]]);
    const o = await ownerPhone("slow-owner"),
      { page, dialog, ctx } = o;
    await o.go("Dues");
    await o.row("Slow line").getByText("₹800").waitFor();
    await cash("Slow line", 300);
    let answers = 0;
    await ctx.route(shop.url + "/functions/**", async (route) => {
      await new Promise((ok) => setTimeout(ok, 10000));
      answers++;
      await route.continue();
    });
    const asked = Date.now();
    await o.ask(o.row("Slow line"));
    assert(Date.now() - asked < 3000, "the preview does not wait for the server");
    await dialog.getByText("Getting the latest dues…").waitFor();
    assert.equal(await dialog.getByRole("link").count(), 0, "old dues cannot be sent by mistake");
    assert(await dialog.getByRole("button", { name: "Please wait…" }).isDisabled());
    const link = dialog.getByRole("link", { name: "Send in English" });
    await link.waitFor({ timeout: 15000 });
    assert(Date.now() - asked >= 10000 && answers > 0, "the server really took 10 seconds");
    assert.match(await o.text(), /₹500 is past the due date/, "the payment is in the message");
    assert.equal(await dialog.getByRole("alert").count(), 0);
    // A normal link: the browser opens it from the tap itself, with no script in between.
    assert.deepEqual(
      [(await link.getAttribute("href")).slice(0, 27), await link.getAttribute("target"), await link.evaluate((a) => a.tagName)],
      ["https://wa.me/919876500000?", "_blank", "A"],
    );
    const tapped = await link.evaluate((a) => {
      const tap = new MouseEvent("click", { bubbles: true, cancelable: true });
      a.addEventListener("click", (e) => (window.stopped = e.defaultPrevented), { once: true });
      document.addEventListener("click", (e) => { window.stopped ||= e.defaultPrevented; e.preventDefault(); }, { once: true });
      a.dispatchEvent(tap);
      return window.stopped;
    });
    assert.equal(tapped, false, "nothing holds the link back");
    // The server is still slow, and the window opens all the same.
    assert.equal(await o.openChat(), "https://wa.me/919876500000");
    assert.deepEqual(o.errors, []);
  },
  "a server that never answers: after 20 seconds the message can be sent with a warning": async () => {
    await owes("Dead line", [[-3, 800]]);
    const o = await ownerPhone("dead-owner"),
      { dialog, ctx } = o;
    await o.go("Dues");
    await ctx.route(shop.url + "/functions/**", () => {});
    await o.ask(o.row("Dead line"));
    await dialog.getByRole("link", { name: "Send in English" }).waitFor({ timeout: 25000 });
    await dialog.getByRole("alert").getByText("No connection to the shop.").waitFor();
    assert.deepEqual(o.errors, []);
  },
  "no signal: a warning with the time of the dues, and the record is sent later": async () => {
    await owes("No signal", [[-2, 900]]);
    const o = await ownerPhone("offline-owner"),
      { page, dialog, ctx } = o;
    await o.go("Dues");
    await ctx.setOffline(true);
    await o.ask(o.row("No signal"));
    const warning = await dialog.getByRole("alert").innerText();
    assert.match(warning, /No connection to the shop\. These dues were last updated on \d{1,2} \w{3,4},? \d{1,2}:\d{2} [ap]m\. Newer payments may be missing/);
    const [popup] = await Promise.all([page.waitForEvent("popup"), dialog.getByRole("link", { name: "Send in English" }).click()]);
    await popup.close();
    await dialog.locator(".message-opened").waitFor();
    assert.equal(shop.table("customers")["No signal"].reminded, undefined);
    // The signal returns while the message is open, so the warning goes away by itself.
    await ctx.setOffline(false);
    await dialog.getByRole("alert").waitFor({ state: "detached" });
    await until(() => shop.table("customers")["No signal"].reminded === day(0), "the waiting record is sent");
    assert.deepEqual(o.errors, []);
  },
  "after a bill, after a payment and on the customer page; a missing number is asked for": async () => {
    await setup("customer", { customer: "No number", limit: 100000000 });
    const o = await ownerPhone("bill-owner"),
      { page, dialog } = o,
      panel = page.locator(".saved-panel");
    await page.getByRole("button", { name: "New bill" }).first().click();
    await dialog.getByPlaceholder("Type a name or choose a saved customer").fill("No number");
    await o.fill("Delivery site", "Lake Road");
    await o.fill("Quantity", "3");
    await o.fill("Cash received now (₹) · optional", "1000");
    await dialog.getByRole("button", { name: "Pay later" }).click();
    await dialog.locator("label").filter({ hasText: /phone/i }).locator("input").first().fill("9876511111");
    await dialog.locator(".modal-foot .primary").click();
    await dialog.waitFor({ state: "hidden" });
    const bill = Object.values(shop.table("loads")).find((l) => l.customer === "No number");
    let words = await o.ask(panel);
    for (const part of ["வணக்கம் No number", bill.bill, "மொத்தம்: ₹3,000", "செலுத்தியது: ₹1,000", "மீதி: ₹2,000"]) assert(words.includes(part), part + " in " + words);
    assert.equal(await dialog.getByRole("tab", { selected: true }).innerText(), "தமிழ்");
    assert.equal(await o.openChat("Tamil"), "https://wa.me/919876511111");
    assert.equal(await o.openChat(), "https://wa.me/919876511111");
    await o.close();
    await until(() => shop.table("loads")[bill.id].messaged === day(0), "the bill is noted");

    // A payment, with the language changed to English on the way.
    await o.go("Collections");
    await page.locator(".content").getByRole("button", { name: "Record payment", exact: true }).first().click();
    await o.choose("Customer", "No number");
    await o.fill("Amount (₹)", "500");
    await o.save();
    await o.ask(panel);
    await dialog.getByRole("button", { name: "Change phone or language" }).click();
    assert.equal(await o.box("Credit limit (₹)").inputValue(), "1000000", "the limit is not lost");
    await o.choose("Message language", "English");
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.getByText("Thank you. We received ₹500").waitFor();
    words = await o.text();
    assert.match(words, /New balance: ₹1,500/);
    for (const lang of ["Tamil", "English"]) assert.equal(await o.openChat(lang), "https://wa.me/919876511111");
    assert.equal(shop.table("customers")["No number"].limit, 100000000);
    await o.close();

    // A customer without a number: the app asks for it, then shows the message again.
    await owes("Needs number", [[-1, 100]], { phone: "" });
    await o.refresh();
    await o.go("Sales & bills");
    await o.tab("Customers");
    await page.locator("tbody tr").filter({ hasText: "Needs number" }).locator(".row-detail").click();
    await o.ask(dialog);
    await dialog.getByText("This customer has no phone number. Add it first.").waitFor();
    assert.equal(await dialog.getByRole("link").count(), 0);
    await dialog.getByRole("button", { name: "Add phone number" }).click();
    await dialog.locator("label").filter({ hasText: /phone/i }).locator("input").first().fill("+91 98765 22222");
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.getByRole("link", { name: "Send in English" }).waitFor();
    assert.equal(await o.openChat(), "https://wa.me/919876522222");
    assert.deepEqual(o.errors, []);
  },
  "a previously shared bill can be marked cancelled in both languages": async () => {
    await setup("customer", { customer: "Cancelled buyer", limit: 100000000, phone: "9876533333", lang: "English" });
    const o = await ownerPhone("cancel-owner"),
      { page, dialog } = o,
      panel = page.locator(".saved-panel");
    const sale = async (load) => {
      await setup("sale", { load, customer: "Cancelled buyer", site: "Site", material: "Sand", unit: "unit", quantity: 1000, rate: 100000, dueDate: day(5) });
      return shop.table("loads")[load].bill;
    };
    const seen = await sale("CX-1"),
      unseen = await sale("CX-2");
    await o.refresh();
    const open = async (bill) => {
      await o.go("Sales & bills");
      await page.locator("tbody tr").filter({ hasText: bill }).locator(".row-detail").click();
      await dialog.locator(".paper").waitFor();
    };
    const cancel = async (bill) => {
      await open(bill);
      await dialog.getByRole("button", { name: "Cancel bill" }).click();
      await o.fill("Reason", "Typed twice");
      await o.save();
    };
    await open(seen);
    await o.ask(dialog);
    await o.openChat();
    await o.close();
    await until(() => shop.table("loads")["CX-1"].messaged, "the bill is noted");
    await o.refresh();
    await cancel(unseen);
    assert.equal(await panel.count(), 0, "nobody was told about this bill");
    await cancel(seen);
    const words = await o.ask(panel, "Tell the customer it is cancelled");
    assert.match(words, new RegExp("This bill is cancelled: " + seen + " \\(₹1,000\\)"));
    assert.equal(await o.openChat(), "https://wa.me/919876533333");
    assert.equal(await o.openChat("Tamil"), "https://wa.me/919876533333");
    await o.close();
    await until(() => shop.table("loads")["CX-1"].cancelTold, "the cancel message is noted");
    await o.refresh();
    await open(seen);
    assert.equal(await dialog.getByRole("button", { name: /WhatsApp|Tell the customer/ }).count(), 0, "said once");
    assert.deepEqual(o.errors, []);
  },
  "a phone in Tamil: the page and the message fit, with no English": async () => {
    await owes("தமிழ் வாங்குபவர்", [[-33, 12345], [0, 99]], { lang: "Tamil" });
    const o = await ownerPhone("tamil-owner"),
      { page, dialog } = o;
    await o.go("Dues");
    await page.getByRole("button", { name: "தமிழ்", exact: true }).click();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "the page does not slide sideways");
      const cut = await page.locator(".remind-panel").evaluate((p) =>
        [...p.querySelectorAll("button, b, small")].filter((x) => x.getBoundingClientRect().right > innerWidth).map((x) => x.textContent));
      assert.deepEqual(cut, []);
    }
    const names = /Oldest|Some days|This day|Next day|Later|Promised|Fresh dues|No signal|No number|Needs number|Cancelled buyer|Slow line|Dead line/g;
    const english = (text) => text.replace(names, "").match(/[A-Za-z]{3,}/g);
    for (const part of [".remind-panel", ".dues-table"]) assert.equal(english(await page.locator(part).innerText()), null, part);
    await o.row("தமிழ் வாங்குபவர்").getByRole("button", { name: "வாட்ஸ்அப்பில் அனுப்பு" }).click();
    await dialog.locator(".message-text").waitFor();
    await dialog.getByRole("link", { name: "தமிழில் அனுப்பு" }).waitFor();
    assert.equal(english((await dialog.innerText()).replace("Visagam Building Materials", "").replace("English", "")), null);
    const wide = await dialog.evaluate((d) => [...d.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).length);
    assert.equal(wide, 0, "nothing is cut off at 320 px");
    if (process.env.LOOK_OUT) {
      await page.setViewportSize({ width: 390, height: 900 });
      await page.screenshot({ path: process.env.LOOK_OUT + "/message-ta.png" });
      await dialog.getByRole("button", { name: "மூடு" }).last().click();
      await page.screenshot({ path: process.env.LOOK_OUT + "/dues-ta.png" });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.getByRole("button", { name: "English" }).click();
      await page.screenshot({ path: process.env.LOOK_OUT + "/dues-en.png" });
    }
    assert.deepEqual(o.errors, []);
  },
};
await runChecks(checks);

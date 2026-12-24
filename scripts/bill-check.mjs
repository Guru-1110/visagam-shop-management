// Checks the bill form, owner approval, bank money and unclosed days in the shared app.
import assert from "node:assert/strict";
import { businessDay } from "../functions/ledger.js";
import { owner, person, runChecks, setup, shop } from "../tests/support/shop-app.mjs";

const day = (n) => businessDay(new Date(Date.now() + n * 86400000));
await setup("material", { material: "Sand", unit: "unit", rate: 100000 });
await setup("adjust", { material: "Sand", quantity: 900000, reason: "Count" });
await setup("vehicle", { vehicle: "Tractor 1", kind: "Tractor", ownership: "Owned" });
await setup("customer", { customer: "Regular", limit: 1000000, phone: "9000000000" });
shop.addUser("kumar@example.test", { role: "driver", name: "Kumar" });
// Nobody closed the last two days. ₹1,000 came in on the first and ₹500 on the second.
for (const [n, cash] of [[-2, 100000], [-1, 50000]])
  shop.put("days", day(n), { id: day(n), status: "open", revision: 1, cash });
shop.put("funds", "drawer", { balance: 150000 });
await setup("book", { book: "OWN", collector: owner.uid, start: 1, end: 50 });
const sell = (serial, amount) =>
  setup("receipt", { customer: "Regular", mode: "Cash", book: "OWN", serial, amount });

// The other checks take money after these days are closed, so the drawer count is exact.
let closed;
const daysClosed = new Promise((ok) => (closed = ok));
async function counter(name, role = "cashier") {
  const p = await person(name, role);
  await setup("book", { book: name, collector: p.who.uid, forDevice: p.who.device, start: 1, end: 50 });
  await daysClosed;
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
    row: (text) => page.locator("tbody tr").filter({ hasText: text }).first(),
    details: (text) => p.row(text).getByRole("button", { name: /View details/ }).click(),
  });
}
const cash = "Cash received now (₹) · optional",
  bank = "UPI or Bank received (₹) · optional",
  reference = "UPI or bank reference",
  phoneBox = "Customer’s phone number";
const of = (table, customer) =>
  Object.values(shop.table(table)).filter((x) => x.customer === customer);

const checks = {
  "two days were not closed: a warning shows, sales continue, and each day closes with its own cash": async () => {
    const o = await person("appa", "owner"),
      { page, dialog } = o;
    const closeDay = async (n, rupees, reason, meanwhile) => {
      await page.locator(".recon").getByText(day(n)).waitFor();
      await o.act("Count drawer");
      await dialog.getByText("Count all the cash in the drawer now").waitFor();
      await o.fill("Amount (₹)", rupees);
      await o.save();
      await meanwhile();
      await o.act("Finalise day");
      await o.fill("Reason · optional", reason);
      await o.save();
      const d = shop.table("days")[day(n)];
      return [d.status, d.expected, d.counted, d.variance];
    };
    try {
      const notice = page.locator(".notice").filter({ hasText: "Not closed yet:" });
      await notice.getByText("Sales can continue").waitFor();
      await notice.getByRole("button", { name: "Review close" }).click();
      // ₹10 is missing. Money taken today between the count and the close stays with today.
      assert.deepEqual(
        await closeDay(-2, "1490", "Ten rupees short", () => sell(1, 20000)),
        ["final", 100000, 99000, -1000],
      );
      assert.deepEqual(
        await closeDay(-1, "1690", "Phones not signed off", () => sell(2, 30000)),
        ["final", 149000, 149000, 0],
      );
      await notice.waitFor({ state: "detached" });
      assert.deepEqual([shop.table("funds").drawer.balance, shop.table("days")[day(0)].cash], [199000, 50000]);
      assert.deepEqual(o.errors, []);
    } finally {
      closed();
    }
  },
  "a cashier sends a credit bill; the owner approves it from another phone": async () => {
    const [c, o] = await Promise.all([counter("devi"), counter("amma", "owner")]);
    await c.newBill("Senthil", 20);
    await c.press("Pay later");
    assert.equal(await c.box("Due date").inputValue(), day(7));
    await c.fill(cash, "5000");
    await c.dialog.getByText("The owner must approve this bill. Do not deliver yet.").waitFor();
    await c.fill(phoneBox, "98765 00001");
    await c.send("Send for approval");
    await c.page.getByText("Waiting for owner approval. Do not deliver yet.").waitFor();
    assert.deepEqual([of("loads", "Senthil").length, of("receipts", "Senthil")[0].amount], [0, 500000]);

    const { limit } = shop.table("customers").Senthil;
    await o.refresh();
    await o.page.locator(".notice").filter({ hasText: "Bills waiting for your approval" }).getByRole("button").click();
    await o.details("Senthil");
    await o.fits("Approval");
    await o.dialog.getByText("9876500001").waitFor();
    await o.dialog.getByRole("button", { name: "Approve ₹15,000 on credit" }).click();
    await o.dialog.waitFor({ state: "hidden" });
    const [load] = of("loads", "Senthil");
    assert.deepEqual([load.due, load.approval.amount, load.dueDate], [1500000, 1500000, day(7)]);
    assert.equal(shop.table("customers").Senthil.limit, limit);

    await c.refresh();
    await c.go("Sales & bills");
    await c.tab("Owner approval");
    await c.row("Senthil").getByText("Approved").waitFor();
    await c.tab("Bills");
    await c.row("Senthil").getByText(load.bill).waitFor();
    assert.deepEqual([...c.errors, ...o.errors], []);
  },
  "a refused bill keeps the money apart until the owner uses it for dues": async () => {
    const [c, o] = await Promise.all([counter("mani"), counter("periyappa", "owner")]);
    await c.newBill("Ramesh", 9);
    await c.press("Pay later");
    await c.fill(cash, "3000");
    await c.fill(phoneBox, "9876500002");
    await c.send("Send for approval");
    await o.refresh();
    await o.go("Sales & bills");
    await o.tab("Owner approval");
    await o.details("Ramesh");
    await o.fill("Reason · optional", "Too much");
    await o.dialog.getByRole("button", { name: "Refuse" }).click();
    await o.dialog.waitFor({ state: "hidden" });
    assert.deepEqual([of("loads", "Ramesh").length, of("receipts", "Ramesh")[0].available], [0, 300000]);
    await o.details("Ramesh");
    await o.dialog.getByText("Money kept for this customer").waitFor();
    await o.dialog.getByRole("button", { name: "Use for dues" }).click();
    await o.save();
    assert.equal(of("receipts", "Ramesh")[0].held, false);
    // It is now the customer's advance, so a small bill needs no new payment.
    await o.newBill("Ramesh", 2);
    await o.dialog.getByText("Paid from the customer’s advance:").waitFor();
    await o.send();
    assert.equal(of("loads", "Ramesh")[0].due, 0);
    assert.deepEqual([...c.errors, ...o.errors], []);
  },
  "cash and UPI on one bill: the bill says do not deliver, dispatch stops, and the owner verifies": async () => {
    const o = await counter("thatha", "owner"),
      { page, dialog } = o;
    await o.newBill("Valli", 5);
    await o.press("Paid in full · UPI");
    await o.fill(cash, "2000");
    assert.equal(await o.box(bank).inputValue(), "3000", "UPI is the rest of the bill");
    await o.fill(reference, "UTR-VALLI");
    await o.send();
    const [load] = of("loads", "Valli");
    assert.equal(load.due, 300000);
    assert.deepEqual(of("receipts", "Valli").map((r) => [r.mode, r.serial, r.verified]), [["Cash", 1, true], ["UPI", 2, false]]);

    await o.go("Sales & bills");
    await o.row("Valli").getByText("Not verified").waitFor();
    await o.details("Valli");
    const totals = dialog.locator(".invoice-totals"),
      printed = dialog.locator(".print-bill");
    await printed.getByText("GSTIN 33TESTONLY0000Z").waitFor();
    assert(!/tax invoice/i.test(await printed.innerText()));
    await dialog.getByText("Payment not verified. Do not deliver yet").waitFor();
    assert.match(await totals.innerText(), /Paid\s+₹2,000\s+Balance due\s+₹3,000\s+Of this, being verified \(UPI\)\s+₹3,000/);
    await dialog.getByRole("button", { name: "Close" }).click();

    const send = async () => {
      await o.go("Dispatch & stock");
      await o.act("Dispatch load");
      await o.choose("Load reference", load.id);
      await o.choose("Driver", { label: "Kumar" });
      await o.fill("Quantity", "1");
      await o.fill("Reference", "DS-" + Date.now());
      await dialog.getByRole("button", { name: "Save entry" }).click();
    };
    await send();
    await dialog.getByRole("alert").getByText("Payment not verified. Do not deliver yet").waitFor();
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await page.locator(".notice").filter({ hasText: "UPI and Bank payments to verify" }).getByRole("button").click();
    const card = page.locator(".verify-list li").filter({ hasText: "Valli" });
    await card.getByText("Do not deliver").waitFor();
    await card.getByRole("button", { name: "Verify" }).click();
    assert.equal(await o.box("Bank reference").inputValue(), "UTR-VALLI");
    await o.save();
    await card.waitFor({ state: "detached" });
    assert.equal(shop.table("loads")[load.id].due, 0);
    await send();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(shop.table("loads")[load.id].dispatched, 1000);
    assert.deepEqual(o.errors, []);
  },
  "no signal: the request waits on the phone, then reaches the owner once": async () => {
    const c = await counter("selvi");
    await c.ctx.setOffline(true);
    await c.newBill("Offline buyer", 6);
    await c.press("Pay later");
    await c.fill(phoneBox, "9876500003");
    await c.fill(cash, "1000");
    await c.dialog.getByText("No signal: the request waits on this phone").waitFor();
    await c.send("Send for approval");
    await c.page.getByText("Saved on this device").waitFor();
    assert.equal(of("approvals", "Offline buyer").length, 0);
    await c.ctx.setOffline(false);
    await c.page.waitForFunction(() => !/awaiting sync/.test(document.body.innerText));
    const asked = of("approvals", "Offline buyer");
    assert.deepEqual(asked.map((w) => [w.status, w.unpaid]), [["waiting", 500000]]);
    assert.equal(of("receipts", "Offline buyer")[0].amount, 100000);
    assert.deepEqual(c.errors, []);
  },
  "the owner sets the new-customer limit and days to pay, and approves one bill on the form": async () => {
    const o = await counter("anna", "owner"),
      { page, dialog } = o;
    await o.go("Shop settings");
    await o.act("Shop settings");
    await o.fill("Credit limit for new customers (₹)", "2000");
    await o.fill("Days to pay for Pay later", "10");
    await o.save();
    assert.deepEqual([shop.table("settings").shop.newLimit, shop.table("settings").shop.payDays], [200000, 10]);
    await o.go("Sales & bills");
    await o.newBill("Within limit", 2);
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.getByRole("alert").getByText("Enter the payment or choose Pay later").waitFor();
    await o.press("Pay later");
    await dialog.getByText("Within the credit limit.").waitFor();
    assert.equal(await o.box("Due date").inputValue(), day(10));
    await o.fill(phoneBox, "9876500004");
    await o.send();
    assert.equal(of("loads", "Within limit")[0].approval, undefined);

    await o.newBill("Large buyer", 50);
    await o.press("Pay later");
    await o.fill(phoneBox, "9876500005");
    const tick = dialog.getByLabel("I approve ₹50,000 on credit for this bill");
    await tick.check();
    // Another amount needs the owner's yes again.
    await o.fill("Quantity", "60");
    const again = dialog.getByLabel("I approve ₹60,000 on credit for this bill");
    assert.equal(await again.isChecked(), false);
    await again.check();
    await o.send();
    const [large] = of("loads", "Large buyer");
    assert.deepEqual([large.due, large.approval.amount], [6000000, 6000000]);
    assert.equal(shop.table("customers")["Large buyer"].limit, 200000);
    assert.deepEqual(o.errors, []);
  },
  "the new screens fit a phone in Tamil and have no English messages": async () => {
    const c = await counter("tamil"),
      { page, dialog } = c;
    await page.getByRole("button", { name: "தமிழ்" }).click();
    await page.getByRole("button", { name: "புதிய பில்" }).first().click();
    await dialog.locator("input[list=list-customer]").fill("Tamil buyer");
    await c.fill("கட்டுமான இடம்", "Lake Road");
    await c.fill("அளவு", "9");
    await dialog.getByRole("button", { name: "சேமி" }).click();
    await dialog.getByRole("alert").getByText("பிறகு செலுத்துவார்").waitFor();
    await dialog.getByRole("button", { name: "பிறகு செலுத்துவார்" }).click();
    await c.fits("Tamil bill");
    const note = await dialog.locator(".callout").innerText();
    assert(!/[A-Za-z]{3}/.test(note), note);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(c.errors, []);
  },
};
await runChecks(checks);

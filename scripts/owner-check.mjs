// Checks the owner's daily work in the shared app, with the settings a new shop starts with:
// credit without approval, and checking UPI and Bank payments.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { businessDay } from "../functions/ledger.js";
import { counter, of, phone, phoneBox, reference, runChecks, setup, shop, signInForm } from "../tests/support/shop-app.mjs";

const day = (n) => businessDay(new Date(Date.now() + n * 86400000));
await setup("policy", { scope: "Pilot", stage: "2" });
await setup("material", { material: "Sand", unit: "unit", rate: 100000 });
await setup("adjust", { material: "Sand", quantity: 900000, reason: "Count" });
await setup("vehicle", { vehicle: "Tractor 1", kind: "Tractor", ownership: "Owned" });
await setup("customer", { customer: "Late payer", limit: 100000, phone: "9000000000" });
await setup("opening", {
  kind: "Customer due", ref: "OLD-1", subject: "Late payer", amount: 50000, dueDate: day(-9), ownerSign: "x", accountant: "y",
});
shop.addUser("kumar@example.test", { role: "driver", name: "Kumar" });

const checks = {
  "a cashier bills on credit with only a warning, and the owner sees it on the home page": async () => {
    const [c, o] = await Promise.all([counter("devi"), counter("appa", "owner")]);
    assert.equal(await c.page.getByText("Credit given today").count(), 0, "the list is for the owner");
    await c.newBill("New buyer", 20);
    await c.press("Pay later");
    await c.dialog.getByText("This is above the credit limit. You can still save this bill.").waitFor();
    assert.equal(await c.box("Due date").inputValue(), day(7));
    await c.fill(phoneBox, "98765 00001");
    await c.send();
    await c.newBill("Late payer", 5);
    await c.press("Pay later");
    await c.dialog.getByText("The customer has an overdue bill. You can still save this bill.").waitFor();
    await c.send();
    const bills = ["New buyer", "Late payer"].map((x) => of("loads", x).at(-1));
    assert.deepEqual(bills.map((l) => l.due), [2000000, 500000]);
    for (const l of bills) assert.match(l.bill, /^VB-\d{6}$/);
    await c.go("Sales & bills");
    assert.equal(await c.page.locator(".tabs").getByRole("button", { name: "Owner approval" }).count(), 0);

    await o.refresh();
    const list = o.page.locator(".credit-today");
    // Other checks give credit in this shop at the same time, so the total is compared with the list.
    const total = () => list.evaluate((x) => {
      const rupees = (el) => Number(el.textContent.replace(/[^0-9]/g, ""));
      return [rupees(x.querySelector("h2")), [...x.querySelectorAll("tbody td:nth-child(2)")].reduce((n, y) => n + rupees(y), 0)];
    });
    await list.getByText("New buyer").waitFor();
    const [shown, added] = await total();
    assert.equal(shown, added);
    const row = list.locator("tbody tr").filter({ hasText: "New buyer" });
    assert.equal(await list.getByRole("columnheader", { name: "Still to pay" }).count(), 1);
    assert.equal(await row.locator("td").nth(2).innerText(), "₹20,000");
    assert.match(await row.innerText(), new RegExp(`${bills[0].bill}[^]*₹20,000[^]*Cashier`));
    const payment = await shop.post(c.who, "receipt", {
      customer: "New buyer", target: bills[0].id, mode: "Cash", amount: 500000, book: "devi", serial: 1,
    });
    assert.equal(payment.status, 200, payment.body.error);
    await o.refresh();
    await row.locator("td").nth(2).getByText("₹15,000").waitFor();
    assert.equal(await row.locator("td").nth(1).innerText(), "₹20,000");
    await o.page.getByRole("button", { name: "தமிழ்" }).click();
    await list.getByRole("columnheader", { name: "இன்னும் செலுத்த வேண்டியது" }).waitFor();
    assert.deepEqual([...c.errors, ...o.errors], []);
  },
  "an empty box, a wrong password and a refusal are told in simple English and Tamil": async () => {
    const c = await counter("selvi"),
      { page, dialog } = c,
      tamil = /[\u0B80-\u0BFF]/;
    // The words the browser shows next to a box, after Save is pressed.
    const told = async (box, value) => {
      await box.fill(value);
      await dialog.locator(".modal-foot .primary").click();
      return box.evaluate((x) => x.validationMessage);
    };
    await c.newBill("Words buyer", 1);
    const quantity = c.box("Quantity");
    assert.equal(await told(quantity, ""), "Fill in this box");
    assert.equal(await told(quantity, "-2"), "Enter 0 or more");
    assert.equal(await told(quantity, "1.2345"), "Too many digits after the point");
    await quantity.fill("1");
    await c.press("Paid in full · Cash");
    await c.send(); // A box that was wrong does not stay wrong.
    await page.getByRole("button", { name: "தமிழ்" }).click();
    await page.getByRole("button", { name: "புதிய பில்" }).first().click();
    await dialog.waitFor();
    assert.match(await told(dialog.locator("input[list=list-customer]"), ""), tamil);
    // The bill has no payment and is not "Pay later", so the rules refuse it.
    await dialog.locator("input[list=list-customer]").fill("Words buyer");
    await dialog.locator("input[type=number]").first().fill("1");
    await dialog.getByText("கட்டுமான இடம்").locator("..").locator("input").fill("Lake Road");
    await dialog.locator(".modal-foot .primary").click();
    const error = dialog.getByRole("alert").filter({ hasText: tamil });
    await error.waitFor();
    assert.match(await error.innerText(), /^[^A-Za-z]+$/);
    assert.deepEqual(c.errors, []);
    // The sign-in page comes before the language, so it shows both.
    const wrong = await phone("wrong-password");
    await wrong.page.getByRole("button", { name: /Open navigation/ }).click();
    await wrong.page.getByRole("button", { name: "Sign out" }).click();
    await wrong.page.getByRole("button", { name: "Sign in" }).click();
    const email = wrong.page.getByLabel("Email");
    assert.match(await email.evaluate((x) => x.validationMessage), /^Fill in this box · [\u0B80-\u0BFF]/);
    await email.fill("wrong-password@example.test");
    await signInForm(wrong.page).fill("not this one");
    await wrong.page.getByRole("button", { name: "Sign in" }).click();
    await wrong.page.getByText(/^The email or password is wrong · [\u0B80-\u0BFF]/).waitFor();
  },
  "payments to verify: count, customer, amount, number, time and who; one tap for Verified": async () => {
    const [c, o] = await Promise.all([counter("mala"), counter("amma", "deputy")]);
    const upi = async (customer, number) => {
      await c.newBill(customer, 3);
      await c.press("Paid in full · UPI");
      if (number) await c.fill(reference, number);
    };
    await upi("UPI buyer");
    await c.send(); // the number is optional
    await upi("Bank buyer", "5566 7788");
    await c.send();
    await c.page.locator(".saved-panel").waitFor();
    // The same number again: a warning that names the first payment, and the bill still saves.
    await upi("Copy buyer", "55667788");
    await c.dialog.locator(".number-used").getByText("Bank buyer · ₹3,000").waitFor();
    await c.fits("Used number");
    await c.send();
    assert.equal(await c.page.locator(".to-verify").count(), 0, "a cashier does not verify");
    await c.go("Collections");
    await c.tab("Not verified");
    const mine = c.page.locator(".verify-list li").filter({ hasText: "UPI buyer" });
    await mine.waitFor();
    assert.equal(await mine.getByRole("button").count(), 0);

    await o.refresh();
    const panel = o.page.locator(".to-verify"),
      card = (name) => panel.locator("li").filter({ hasText: name });
    await card("Copy buyer").first().waitFor();
    // Other checks take UPI money in this shop at the same time, so the heading is compared with its list.
    const heading = () => panel.evaluate((x) => {
      const money = [...x.querySelectorAll("li .verify-line:first-child b:last-child")].map((b) => Number(b.textContent.replace(/[^0-9]/g, "")));
      return [x.querySelector("h2").textContent, `Payments to verify · ${money.length} · ₹${money.reduce((a, b) => a + b, 0).toLocaleString("en-IN")}`];
    });
    const [title, expected] = await heading();
    assert.equal(title, expected);
    assert.match(await card("Bank buyer").first().innerText(), /₹3,000[^]*UPI · 55667788[^]*\d{1,2}:\d\d [ap]m[^]*Entered by Cashier/i);
    await card("UPI buyer").getByText("No reference number").waitFor();
    await card("UPI buyer").getByRole("button", { name: "Verified", exact: true }).click();
    await card("UPI buyer").waitFor({ state: "detached" });
    assert.deepEqual([of("loads", "UPI buyer")[0].due, of("receipts", "UPI buyer")[0].verified], [0, true]);
    const first = panel.locator("li").filter({ hasNotText: "used before" }).filter({ hasText: "Bank buyer" });
    await first.getByRole("button", { name: "Verified", exact: true }).click();
    await first.waitFor({ state: "detached" });
    // The repeated number asks once more.
    await card("Copy buyer").getByRole("button", { name: "Verified", exact: true }).click();
    await card("Copy buyer").getByText("Did the money come twice in the bank?").waitFor();
    assert.equal(of("receipts", "Copy buyer")[0].verified, false);
    await card("Copy buyer").getByRole("button", { name: "Yes, verified" }).click();
    await card("Copy buyer").waitFor({ state: "detached" });
    assert.equal(of("receipts", "Copy buyer")[0].verified, true);
    assert.deepEqual([...c.errors, ...o.errors], []);
  },
  "not received: the bill stays unpaid and blocked, until the owner allows it on credit": async () => {
    const o = await counter("thatha", "owner"),
      { page, dialog } = o;
    await o.newBill("No money", 4);
    await o.press("Paid in full · UPI");
    await o.box("Received by").selectOption("Bank");
    await o.send();
    const [load] = of("loads", "No money"),
      card = page.locator(".to-verify li").filter({ hasText: "No money" });
    await o.go("Overview");
    await card.getByText("Do not deliver").waitFor();
    await card.getByRole("button", { name: "Not received" }).click();
    await card.getByText("The bill stays unpaid.").waitFor();
    await card.getByRole("button", { name: "Go back" }).click();
    assert.equal(of("receipts", "No money")[0].reversed, undefined);
    await card.getByRole("button", { name: "Not received" }).click();
    await card.getByRole("button", { name: "Yes, not received" }).click();
    await card.waitFor({ state: "detached" });
    await o.go("Sales & bills");
    await o.row("No money").getByText("Due", { exact: true }).waitFor();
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
    await dialog.getByRole("alert").getByText("Payment not received. Do not deliver yet").waitFor();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await o.go("Sales & bills");
    await o.details("No money");
    await dialog.getByText("Payment not received. Do not deliver yet").waitFor();
    await dialog.getByRole("button", { name: "Allow on credit" }).click();
    await o.fill("Customer’s phone number", "9876500031");
    await o.save();
    await o.row("No money").waitFor();
    await send();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(shop.table("loads")[load.id].dispatched, 1000);
    await o.go("Overview");
    const credit = page.locator(".credit-today tbody tr").filter({ hasText: "No money" });
    await credit.waitFor();
    assert.deepEqual((await credit.locator("td").allInnerTexts()).slice(1, 3), ["₹4,000", "₹4,000"]);
    assert.deepEqual(o.errors, []);
  },
  "customers and old dues from a CSV file: one wrong row saves nothing, then all are saved": async () => {
    const o = await counter("ezhil", "owner"),
      { page, dialog } = o;
    const file = (rows) => ({
      name: "customers.csv", mimeType: "text/csv",
      buffer: Buffer.from("\ufeffName,Phone,Credit limit,Old due,Due date,Bill number,Language\r\n" + rows.join("\r\n")),
    });
    const many = Array.from({ length: 120 }, (_, i) => `List customer ${i},98765${String(i).padStart(5, "0")},5000,${i % 2 ? 250.5 : ""},${i % 2 ? "05/11/2026" : ""},,English`);
    await o.go("Shop settings");
    await page.getByRole("button", { name: "Import customers and old dues" }).click();
    const [example] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download example" }).click()]);
    assert.equal(example.suggestedFilename(), "visagam-customers-example.csv");
    const input = dialog.locator("input[type=file]"),
      save = dialog.getByRole("button", { name: "Save all customers" });
    await input.setInputFiles(file([...many, "Late payer,,,10,05/11/2026,,"]));
    await dialog.getByText("Rows to correct: 1. Nothing is saved until every row is right.").waitFor();
    // The wrong row is the first one in the list.
    assert.match(await dialog.locator("tbody tr").first().innerText(), /122\s+Late payer\s+This customer is already saved/);
    assert(await save.isDisabled());
    await o.fits("Import list");
    await input.setInputFiles(file(["\ufffd"]));
    await input.setInputFiles(file(many));
    await dialog.locator(".import-total").getByText("₹15,030").waitFor();
    assert.equal(of("loads", "List customer 1").length, 0);
    await save.click();
    await dialog.waitFor({ state: "hidden" });
    await page.getByText("120 customers saved").waitFor();
    const saved = Object.values(shop.table("customers")).filter((c) => /^List customer/.test(c.id));
    assert.deepEqual([saved.length, saved[1].limit, of("loads", "List customer 1")[0].due], [120, 500000, 25050]);
    await o.go("Dues");
    await page.locator(".dues-table tbody tr").filter({ hasText: "List customer 119" }).getByText("₹250.50").first().waitFor();
    // The four lists for Excel.
    await o.go("Shop settings");
    for (const [name, words] of [["Customers", "List customer 119,"], ["Bills", "OLD-"], ["Payments", "Receipt,"], ["Dues", "List customer 1,"]]) {
      const [down] = await Promise.all([page.waitForEvent("download"), page.locator(".ops-line").getByRole("button", { name, exact: true }).click()]);
      const text = await readFile(await down.path(), "utf8");
      assert(text.includes(words), name);
      assert.match(down.suggestedFilename(), /^visagam-\w+-\d{4}-\d\d-\d\d\.csv$/);
    }
    assert.deepEqual(o.errors, []);
  },
  "the owner's lists fit a phone in Tamil and have no English messages": async () => {
    const o = await counter("tamil", "owner"),
      { page, dialog } = o;
    await o.newBill("Tamil buyer", 3);
    await o.press("Paid in full · UPI");
    await o.send();
    await o.newBill("Tamil credit", 3);
    await o.press("Pay later");
    await o.fill(phoneBox, "9876500032");
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "தமிழ்")?.click());
    const note = await dialog.locator(".callout").last().innerText();
    assert(!/[A-Za-z]{3}/.test(note), note);
    await dialog.getByRole("button", { name: "சேமி" }).click();
    await dialog.waitFor({ state: "hidden" });
    await o.go("மேலோட்டம்");
    const card = page.locator(".to-verify li").filter({ hasText: "Tamil buyer" });
    await card.getByRole("button", { name: "வரவில்லை" }).click();
    await page.locator(".credit-today").getByText("Tamil credit").waitFor();
    for (const at of [".to-verify", ".credit-today"]) {
      // Names of customers and receipt books, also from the checks that run at the same time.
      // Someone without a name is shown by the first letters of their code, like "abcd".
      const names = [...Object.keys(shop.table("members")).map((x) => x.slice(0, 4)), ...Object.keys(shop.table("customers")), ...Object.keys(shop.table("books")).map((x) => x + "-\\d+"), "VB-\\d+"];
      const words = (await page.locator(at).innerText()).replace(new RegExp(names.join("|"), "gi"), "");
      assert(!/[A-Za-z]{3}/.test(words), words);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(o.errors, []);
  },
};
await runChecks(checks);

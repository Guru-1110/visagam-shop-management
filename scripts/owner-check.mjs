// Checks the owner's daily work in the shared app, with the settings a new shop starts with:
// credit without approval, and checking UPI and Bank payments.
import assert from "node:assert/strict";
import { businessDay } from "../functions/ledger.js";
import { counter, of, phoneBox, runChecks, setup, shop } from "../tests/support/shop-app.mjs";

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
    await list.getByText("Credit given today · ₹25,000").waitFor();
    const row = list.locator("tbody tr").filter({ hasText: "New buyer" });
    assert.match(await row.innerText(), new RegExp(`${bills[0].bill}[^]*₹20,000[^]*Cashier`));
    assert.deepEqual([...c.errors, ...o.errors], []);
  },
};
await runChecks(checks);

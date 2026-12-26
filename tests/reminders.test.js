import test from "node:test";
import assert from "node:assert/strict";
import { creditFor, viewFor, memoryStore } from "../functions/ledger.js";
import { cancelToTell, dues, messageFor, reminderRows, reminders, whatsappLink } from "../src/reminders.js";
import { say } from "../src/messages.js";
import { dayOf, shop } from "./support/ledger-shop.mjs";
const about = { shop: "Visagam Building Materials", phone: "90000 00000" };
const ago = (today, n) => new Date(Date.parse(today) - n * 86400000).toISOString().slice(0, 10);
// A customer with old dues, as [days late, rupees]. A minus number is a due date in the future.
async function owes(s, customer, list, more = {}) {
  await s.run("customer", { customer, limit: 100000000, phone: "9876543210", ...more });
  for (const [i, [late, amount]] of list.entries())
    await s.run("opening", {
      kind: "Customer due", ref: `${customer} ${i + 1}`, subject: customer, amount: amount * 100,
      dueDate: ago(dayOf(1), late), ownerSign: "x", accountant: "y",
    });
}
const names = (list) => list.map((x) => x.id);
const today = dayOf(1);
const text = (s, ask, day = today) => messageFor(s.data, ask, { today: day, ...about }).text;
const has = (message, ...parts) => {
  for (const part of parts) assert(message?.includes(part), `"${part}" is missing in:\n${message}`);
};

test("Tamil and English share the bills, dates and money in all four WhatsApp messages", async () => {
  const s = await shop();
  const customer = "Ravi குமார்", shopName = "கடை VBM & Co";
  await owes(s, customer, [[3, 500], [-4, 700]], { lang: "English" });
  const bill = await s.bill(2, { customer, newCustomer: false, payLater: true, digital: 50000 });
  const receipt = await s.cash(15000, { customer });
  const check = (ask, numbers) => {
    const m = messageFor(s.data, ask, { today, ...about, shop: shopName });
    assert.equal(m.lang, "English");
    const { Tamil, English } = m.texts;
    const facts = (text) => (text.match(/₹[\d,.]+|\d{2}-\d{2}-\d{4}|VB-\d+/g) || []).sort();
    assert.deepEqual(facts(Tamil), facts(English));
    for (const body of [Tamil, English]) has(body, shopName, customer, ...numbers);
    const prose = (body) => [customer, shopName, ...numbers].reduce((str, name) => str.replaceAll(name, ""), body);
    assert.doesNotMatch(prose(Tamil), /[A-Za-z]/);
    assert.doesNotMatch(prose(English), /[\u0B80-\u0BFF]/);
    assert.match(Tamil, /வணக்கம்/);
    assert.match(English, /Dear/);
    return m;
  };
  const number = s.data.loads[bill.load].bill;
  check({ kind: "bill", ref: bill.load }, [number, "₹2,000", "14-12-2026"]);
  const all = [number, customer + " 1", customer + " 2"];
  check({ kind: "paid", ref: receipt.id }, [...all, "C-2", "₹150", "07-12-2026"]);
  check({ kind: "due", customer }, all);
  await s.run("reminder", { customer, kind: "bill", bills: [bill.load], lang: "English" });
  await s.run("cancelBill", { ref: bill.load, reason: "Wrong" });
  check({ kind: "cancelled", ref: bill.load }, [number, "₹2,000"]);
  for (const lang of ["Tamil", "English"]) {
    await s.run("reminder", { customer, kind: "cancelled", ref: bill.load, bills: [bill.load], lang });
    assert.equal(cancelToTell({ cancelled: true, lines: [s.data.loads[bill.load]] }), lang === "Tamil");
  }
});

test("one daily reminder retains both opening times, separate receipts and delayed offline opens", async () => {
  const s = await shop();
  const open = (lang, more = {}, opts) => s.run("reminder", {
    customer: "Regular", kind: "due", bills: [], lang, ...more,
  }, s.who.owner, opts);
  const first = await open("Tamil");
  await open("English");
  const rows = () => reminderRows(Object.values(s.data.events)).filter((e) => e.type === "reminder");
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].opened.Tamil, s.data.events[first.id].at);
  assert(rows()[0].opened.English > rows()[0].opened.Tamil);
  assert.equal(s.data.customers.Regular.reminded, today);
  await assert.rejects(open("Other"));
  await open("Tamil", { kind: "paid", ref: "R1" });
  await open("English", { kind: "paid", ref: "R2" });
  s.goTo(2);
  await open("English");
  const created = Date.parse("2026-12-07T11:45:00+05:30");
  await open("Tamil", {}, { day: 1, event: { offline: true, created } });
  assert.equal(rows().length, 4);
  assert.equal(rows().find((e) => e.day === today && e.p.kind === "due").opened.Tamil, created);
  assert.equal(s.data.customers.Regular.reminded, dayOf(2));
});

test("dues are split by how late they are, with the worst customer first", async () => {
  const s = await shop();
  await owes(s, "Edges", [[-5, 1], [0, 2], [1, 4], [30, 8], [31, 16], [60, 32], [61, 64], [90, 128], [91, 256]]);
  await owes(s, "Big but not late", [[-3, 90000]]);
  await owes(s, "Little late", [[2, 50]]);
  await owes(s, "More late", [[3, 700]]);
  await owes(s, "Paid", [[40, 10]]);
  await s.cash(1000, { customer: "Paid" });
  const list = dues(s.data, today);
  assert.deepEqual(names(list), ["Edges", "More late", "Little late", "Big but not late"]);
  assert.deepEqual(list[0].parts, [300, 1200, 4800, 19200, 25600]);
  assert.equal(list[0].due, 51100);
  assert.equal(list[0].late, 50800);
  assert.equal(list[0].days, 91);
  await s.cash(500, { customer: "Little late" });
  const row = dues(s.data, today).find((x) => x.id === "Little late");
  assert.equal(row.due, 4500);
  assert.equal(row.last.amount, 500);
  assert.equal(row.last.day, today);
});
test("today's reminders: due tomorrow, due today and overdue, each customer once", async () => {
  const s = await shop();
  await owes(s, "Tomorrow", [[-1, 100]]);
  await owes(s, "Today", [[0, 100], [-1, 100]]);
  await owes(s, "Late", [[4, 100], [0, 100], [-1, 100]]);
  await owes(s, "Next week", [[-7, 100]]);
  const list = reminders(dues(s.data, today), today);
  assert.deepEqual([list.overdue, list.today, list.tomorrow].map(names), [["Late"], ["Today"], ["Tomorrow"]]);
});
test("a promised date pauses the reminders only, and they start again when it passes", async () => {
  const s = await shop({ askOwner: true });
  await owes(s, "Promise", [[5, 1000]]);
  await s.run("promise", { customer: "Promise", date: dayOf(4) });
  const shown = (day) => names(reminders(dues(s.data, day), day).overdue);
  assert.deepEqual([1, 4, 5].map((n) => shown(dayOf(n))), [[], [], ["Promise"]]);
  const [row] = dues(s.data, today);
  assert.deepEqual([row.days, row.late, row.paused], [5, 100000, true]);
  // The customer is still overdue for the ledger, so new credit still needs the owner.
  assert.equal(creditFor(s.data.customers.Promise, Object.values(s.data.loads), [], today).overdue, true);
  const bill = await s.bill(1, { customer: "Promise", newCustomer: false, payLater: true });
  assert.equal(bill.status, "waiting");
  // A part payment does not end the matter. The reminder comes after the promised date.
  await s.cash(40000, { customer: "Promise" });
  assert.deepEqual(shown(dayOf(4)), []);
  assert.deepEqual(shown(dayOf(5)), ["Promise"]);
  // Once everything is paid the promise is kept, so it does not silence a later bill.
  await s.cash(60000, { customer: "Promise" });
  assert.equal(s.data.customers.Promise.promise, "");
  assert.deepEqual(dues(s.data, today), []);
});
test("Indian phone numbers open the right WhatsApp chat", () => {
  for (const typed of ["9876543210", "98765 43210", "98765-43210", "+91 98765 43210", "919876543210", "09876543210", "00919876543210"])
    assert.equal(whatsappLink(typed, "hi"), "https://wa.me/919876543210?text=hi", typed);
  // Ten digits are always a number without the 91, even when they start with 91.
  assert.equal(whatsappLink("9198765432", "hi"), "https://wa.me/919198765432?text=hi");
  assert.equal(whatsappLink("+971 50 123 4567", "hi"), "https://wa.me/971501234567?text=hi");
  for (const typed of ["", undefined, "12345", "987654321"]) assert.equal(whatsappLink(typed, "hi"), "", String(typed));
  const sent = "பில் & ₹1,000 #1\nநன்றி?";
  assert.equal(new URL(whatsappLink("9876543210", sent)).searchParams.get("text"), sent);
});
test("the bill message has the shop, customer, number, total, paid, remaining and due date", async () => {
  const s = await shop();
  await s.run("material", { material: "Cement", unit: "bag", rate: 40000 });
  await s.run("adjust", { material: "Cement", quantity: 900000, reason: "Count" });
  await s.run("customer", { customer: "Kannan", limit: 100000000, phone: "9876543210", lang: "English" });
  const item = (load, material, unit, quantity, rate) => ({ load, material, unit, quantity, rate });
  const bill = await s.bill(1, {
    customer: "Kannan", newCustomer: false, load: undefined, material: undefined, unit: undefined, quantity: undefined, rate: undefined,
    items: [item("A1", "Sand", "unit", 2000, 100000), item("A2", "Cement", "bag", 5000, 40000), item("A3", "Sand", "unit", 1000, 100000)],
    dueDate: dayOf(8), paid: 100000, payLater: true,
  });
  assert.equal(bill.status, "posted");
  const { bill: number } = s.data.loads.A1,
    ask = { kind: "bill", ref: "A2" };
  const english = messageFor(s.data, ask, { today, ...about });
  assert.equal(english.phone, "919876543210");
  assert.deepEqual(english.bills, ["A1"], "the bill is noted once, not per item");
  has(english.text, about.shop, "Kannan", number, "Total: ₹5,000", "Paid: ₹1,000", "Remaining: ₹4,000", "Due date: 14-12-2026", about.phone);
  // Tamil is the language until the owner chooses another.
  await s.run("customer", { customer: "Kannan", limit: 100000000, phone: "", lang: "Tamil" });
  has(text(s, ask), "வணக்கம் Kannan", `பில் எண்: ${number}`, "மொத்தம்: ₹5,000", "செலுத்தியது: ₹1,000", "மீதி: ₹4,000", "கெடு தேதி: 14-12-2026");
  await s.run("customer", { customer: "Asked nothing", limit: 0, phone: "9876543210" });
  assert.equal(s.data.customers["Asked nothing"].lang, "Tamil");
  // A bill for someone who owes more also says the whole balance.
  await s.run("opening", { kind: "Customer due", ref: "Old 1", subject: "Kannan", amount: 50000, dueDate: dayOf(3), ownerSign: "x", accountant: "y" });
  has(text(s, ask), "மொத்த நிலுவை: ₹4,500");
});
test("after a payment the message thanks the customer and shows the new balance", async () => {
  const s = await shop();
  await owes(s, "Payer", [[3, 1000], [-4, 500]], { lang: "English" });
  const paid = await s.cash(120000, { customer: "Payer" });
  const some = text(s, { kind: "paid", ref: paid.id });
  has(some, "Thank you", "₹1,200", "New balance: ₹300", "Payer 2");
  assert(!some.includes("Payer 1"), "a paid bill is not listed");
  const upi = await s.cash(30000, { customer: "Payer", mode: "UPI", bankRef: "U1" }),
    checking = text(s, { kind: "paid", ref: upi.id });
  has(checking, "UPI payment of ₹300", "being verified", "New balance: ₹300");
  assert(!/received/i.test(checking), "unverified money is not called received");
  await s.run("verify", { ref: upi.id, bankRef: "U1" });
  has(text(s, { kind: "paid", ref: upi.id }), "₹300", "Nothing is due now");
  await s.run("reverseReceipt", { ref: paid.id, reason: "Wrong person" });
  assert.equal(messageFor(s.data, { kind: "paid", ref: paid.id }, { today, ...about }).problem, "This receipt was reversed");
});
test("reminders are polite before the due date, firmer when late, and list every unpaid bill with one total", async () => {
  const s = await shop();
  const due = { kind: "due", customer: "Polite" };
  await owes(s, "Polite", [[-1, 500]], { lang: "English" });
  has(text(s, due), "friendly reminder", "tomorrow", "Polite 1", "Total: ₹500", "Paid: ₹0", "Remaining: ₹500", "Due date: 08-12-2026");
  await owes(s, "Firm", [[12, 1000], [2, 300], [-6, 200]], { lang: "English" });
  const firm = text(s, { kind: "due", customer: "Firm" });
  has(firm, "₹1,300 is past the due date", "Please pay", "Firm 1", "Firm 2", "Firm 3", "12 days late", "2 days late", "Total remaining: ₹1,500");
  assert(!firm.includes("friendly"));
  has(firm, "past the due date.\nPlease pay");
  await s.run("customer", { customer: "Firm", limit: 100, phone: "", lang: "Tamil" });
  has(text(s, { kind: "due", customer: "Firm" }), "₹1,300", "தயவுசெய்து", "12 நாள் தாமதம்", "மொத்த நிலுவை: ₹1,500");
  // Money that is not verified is never counted as paid.
  await s.cash(100000, { customer: "Firm", mode: "Bank", bankRef: "B9" });
  has(text(s, { kind: "due", customer: "Firm" }), "மொத்த நிலுவை: ₹1,500", "சரிபார்ப்பில் உள்ளது: ₹1,000");
  // A promise is mentioned with thanks, and when it was not kept.
  await s.run("customer", { customer: "Firm", limit: 100, phone: "", lang: "English" });
  await s.run("promise", { customer: "Firm", date: dayOf(3) });
  const before = text(s, { kind: "due", customer: "Firm" });
  has(before, "Thank you for telling us that you will pay on 09-12-2026");
  assert(!before.includes("Please pay"));
  has(text(s, { kind: "due", customer: "Firm" }, dayOf(5)), "The date you promised, 09-12-2026, has passed");
  await s.cash(50000, { customer: "Polite" });
  assert.equal(messageFor(s.data, due, { today, ...about }).problem, "This customer has nothing due");
});
test("a long list of bills stays short enough for a link, and the total is still right", async () => {
  const s = await shop();
  await owes(s, "Many", Array.from({ length: 30 }, (_, i) => [40 - i, 100]));
  const { text: message, bills } = messageFor(s.data, { kind: "due", customer: "Many" }, { today, ...about });
  has(message, "Many 1 ", "Many 10 ", "மேலும் 20 பில்கள்: ₹2,000", "மொத்த நிலுவை: ₹3,000");
  assert.equal(bills.length, 10, "only the bills in the message are noted");
  assert(whatsappLink("9876543210", message).length < 8000, String(whatsappLink("9876543210", message).length));
});
test("no message for a waiting or cancelled bill, except to say it is cancelled after it was opened", async () => {
  const s = await shop({ askOwner: true });
  const ask = (ref, kind = "bill") => messageFor(s.data, { kind, ref }, { today, ...about });
  const waiting = await s.bill(1, { load: "W1", phone: "9876543210", payLater: true });
  assert.equal(waiting.status, "waiting");
  assert.equal(ask("W1").problem, "This is not a bill yet. Wait for the owner’s approval");
  const bill = async (load) => {
    await s.bill(1, { load, customer: "Regular", newCustomer: false, payLater: true });
    return s.data.loads[load].bill;
  };
  await bill("C1");
  await s.run("cancelBill", { ref: "C1", reason: "Mistake" });
  assert.equal(ask("C1").problem, "This bill is cancelled");
  assert.equal(ask("C1", "cancelled").problem, "This bill was not opened in WhatsApp before");
  const number = await bill("C2");
  assert.equal(ask("C2", "cancelled").problem, "This bill is not cancelled");
  await s.run("reminder", { customer: "Regular", kind: "bill", bills: ["C2"] });
  await s.run("cancelBill", { ref: "C2", reason: "Mistake" });
  has(ask("C2", "cancelled").text, number, "ரத்து செய்யப்பட்டது");
  await s.run("customer", { customer: "Regular", limit: 500000, phone: "", lang: "English" });
  has(ask("C2", "cancelled").text, "This bill is cancelled", number);
  await s.run("reminder", { customer: "Regular", kind: "cancelled", bills: ["C2"] });
  assert.equal(s.data.loads.C2.cancelTold, today);
});
test("'Reminder opened' keeps the date, moves no money, and only the owner can record it", async () => {
  const s = await shop();
  await owes(s, "Late", [[4, 100]]);
  const [load] = Object.values(s.data.loads);
  await s.cash(5000);
  await s.run("count", { amount: s.drawer });
  const before = structuredClone(s.data);
  await s.run("reminder", { customer: "Late", kind: "due", bills: [load.id] });
  assert.equal(s.data.customers.Late.reminded, today);
  assert.equal(s.data.loads[load.id].messaged, today);
  assert.equal(dues(s.data, today)[0].reminded, today);
  assert.deepEqual([s.data.days, s.data.funds, s.data.receipts], [before.days, before.funds, before.receipts]);
  assert.deepEqual({ ...s.data.loads[load.id], messaged: undefined }, { ...before.loads[load.id], messaged: undefined });
  for (const role of ["cashier", "deputy", "driver"])
    await assert.rejects(s.run("reminder", { customer: "Late", kind: "due", bills: [] }, s.who[role]), /another role/);
  // Opened with no signal on a day that is over by now: still kept, and it does not go back in time.
  s.goTo(3);
  await s.run("reminder", { customer: "Late", kind: "due", bills: [load.id] });
  await s.run("reminder", { customer: "Late", kind: "due", bills: [load.id] }, s.who.owner, { day: 2, event: { offline: true } });
  assert.equal(s.data.customers.Late.reminded, dayOf(3));
  assert.equal(s.data.settings.activeDay.day, today, "a reminder does not start a business day");
  // A name that is not known goes to review and is not lost.
  assert.equal((await s.run("reminder", { customer: "Nobody", kind: "due", bills: [] })).status, "review");
});
test("changing a customer's phone or language keeps the rest of the account", async () => {
  const s = await shop();
  await s.run("customer", { customer: "Kept", limit: 1000, collector: "driver", phone: "9876543210" });
  await s.run("promise", { customer: "Kept", date: dayOf(4), note: "After harvest" });
  await s.run("customer", { customer: "Kept", limit: 1000, phone: "9876500000", lang: "English" });
  const { collector, promise, phone, lang } = s.data.customers.Kept;
  assert.deepEqual([collector, promise, phone, lang], ["driver", dayOf(4), "9876500000", "English"]);
  // An entry from an older app does not know about languages.
  await s.old("customer", { customer: "Kept", limit: 2000, phone: "" });
  assert.equal(s.data.customers.Kept.lang, "English");
  // The driver still sees the customer.
  assert(( await viewFor(memoryStore(s.data), s.who.driver)).customers.Kept);
});
test("Tamil messages and warnings have no English words", async () => {
  const s = await shop();
  await owes(s, "Tamil", [[5, 100], [-1, 100]]);
  await s.run("promise", { customer: "Tamil", date: dayOf(2) });
  const upi = await s.cash(1000, { customer: "Tamil", mode: "UPI", bankRef: "U2" });
  const all = [text(s, { kind: "due", customer: "Tamil" }), text(s, { kind: "due", customer: "Tamil" }, dayOf(4)), text(s, { kind: "paid", ref: upi.id })];
  for (const message of all)
    assert.equal(message.replaceAll(about.shop, "").replaceAll("Tamil", "").match(/[A-Za-z]{2,}/g), null, message);
  for (const problem of [
    "This is not a bill yet. Wait for the owner’s approval", "This bill is cancelled", "This bill is not cancelled",
    "This bill was not opened in WhatsApp before", "This receipt was reversed", "This customer has nothing due", "Choose a saved customer",
  ])
    assert.match(say(problem, true), /[஀-௿]/, problem);
});

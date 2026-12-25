// Lists as CSV files: customers and old dues in, and four lists out.
import test from "node:test";
import assert from "node:assert/strict";
import { collectedOn, salesOn } from "../functions/ledger.js";
import { creditGivenOn, recentBills } from "../src/bills.js";
import { csvText, exportList, readImport, template } from "../src/csv.js";
import { dues } from "../src/reminders.js";
import { statementOf } from "../src/statement.js";
import { dayOf, shop } from "./support/ledger-shop.mjs";
const bytes = (text) => new TextEncoder().encode(text);
const read = (s, text) => readImport(typeof text === "string" ? bytes(text) : text, s.data, dayOf(1));
const problems = (r) => r.rows.map((x) => x.problems);
const head = "Name,Phone,Credit limit,Old due,Due date,Bill number,Language\n";

test("old dues are not today's sales, and a payment for them is today's collection", async () => {
  const s = await shop();
  await s.run("opening", {
    kind: "Customer due", ref: "OLD-1", subject: "Regular", amount: 700000, dueDate: dayOf(1), ownerSign: "x", accountant: "y",
  });
  assert.equal(salesOn(s.data, dayOf(1)), 0);
  await s.bill(2, { paid: 200000 });
  await s.cash(100000);
  assert.deepEqual([salesOn(s.data, dayOf(1)), collectedOn(s.data, dayOf(1))], [200000, 300000]);
});
test("a file from Excel is read: English or Tamil headings, rupees, dates and quotes", async () => {
  const s = await shop();
  const a = read(s, "\ufeff" + head + '"Raja, Sons","98765 43210","1,00,000","₹12,500.50",05/11/2026,B-77,English\r\nமுருகன்,,,,,,\r\n\r\n');
  assert.deepEqual(a.rows.map((x) => x.value), [
    { customer: "Raja, Sons", phone: "98765 43210", limit: 10000000, due: 1250050, dueDate: "2026-11-05", bill: "B-77", lang: "English" },
    { customer: "முருகன்", phone: "", limit: null, due: 0, dueDate: "", bill: "", lang: "Tamil" },
  ]);
  assert.deepEqual([problems(a), a.rows.map((x) => x.line)], [[[], []], [2, 3]]);
  // Semicolons or tabs, another order, and Tamil headings.
  for (const x of [";", "\t"]) {
    const b = read(s, ["பழைய நிலுவை", "பெயர்", "கெடு தேதி"].join(x) + "\n" + ["500", "Kala", "2026-11-05"].join(x));
    assert.deepEqual([b.rows[0].value.customer, b.rows[0].value.due, b.rows[0].value.dueDate], ["Kala", 50000, "2026-11-05"]);
  }
  // Bills get numbers that nobody has used.
  await s.run("opening", { kind: "Customer due", ref: "OLD-4", subject: "Regular", amount: 100, dueDate: dayOf(1), ownerSign: "x", accountant: "y" });
  const c = read(s, head + "A,,,10,1-11-2026,,\nB,,,20,,,");
  assert.deepEqual(c.rows.map((x) => [x.value.bill, x.value.dueDate]), [["OLD-5", "2026-11-01"], ["OLD-6", dayOf(1)]]);
  assert.match(c.rows[1].warnings.join(), /No due date/);
  // The empty form can be filled in and read again.
  const t = read(s, template(false));
  assert.deepEqual([t.error, problems(t).flat()], [undefined, []]);
  assert.equal(read(s, template(true)).error, undefined);
});
test("wrong rows are named with their line, and duplicates are found", async () => {
  const s = await shop();
  const r = read(s, head + [
    "Good one,9876500001,1000,10,01/11/2026,,", "regular ,,,,,,", "Twice,,,,,,", " TWICE,,,,,,", ",9876500001,,,,,",
    "Bad due,,,12.345,01/11/2026,,", "Bad date,,,10,31/02/2026,,", "Bad phone,12ab,,,,,", "Bad lang,,,,,,French",
    "Minus,,,-10,01/11/2026,,", "Same bill,,,10,01/11/2026,X-1,", "Same bill 2,,,10,01/11/2026,x-1,", "a/b,,,,,,", "Limit,,1e5,,,,",
  ].join("\n"));
  const found = Object.fromEntries(r.rows.filter((x) => x.problems.length).map((x) => [x.line, x.problems.join(" + ")]));
  assert.deepEqual(found, {
    3: "This customer is already saved", 5: "This name is in the file twice", 6: "Name is invalid", 7: "Enter the amount in rupees, like 12500 or 12500.50",
    8: "Invalid date", 9: "Invalid receipt phone", 10: "Choose a valid option", 11: "Enter the amount in rupees, like 12500 or 12500.50",
    13: "This bill number is already used", 14: "Name is invalid", 15: "Enter the amount in rupees, like 12500 or 12500.50",
  });
  const same = read(s, head + "One,9000000000,,,,,\nTwo,90000 11111,,,,,\nThree,+91 9000011111,,,,,");
  assert.deepEqual(same.rows.map((x) => [x.problems.length, x.warnings.length]), [[0, 1], [0, 0], [0, 1]], "the same phone is only a warning");
});
test("a file that cannot be read says why", async () => {
  const s = await shop();
  const error = (x) => read(s, x).error;
  assert.equal(error(new Uint8Array([78, 97, 109, 101, 10, 0xe9, 0x41])), "Save the file as “CSV UTF-8” and choose it again");
  assert.equal(error("Phone,Due\n1,2"), "The first line must have the headings of the example file");
  assert.equal(error(head), "The file has no customers");
  assert.equal(error(head + "x,,,,,,\n".repeat(501)), "Use a file with up to 500 customers");
  assert.equal(error("PK\u0003\u0004 zip"), "The first line must have the headings of the example file");
  assert.match(error(head + "???,,,,,,") || read(s, head + "???,,,,,,").rows[0].problems.join(), /CSV UTF-8/);
});
test("all or nothing: one wrong row saves nothing, on the server too", async () => {
  const s = await shop();
  const row = (customer, more) => ({ customer, phone: "", limit: null, due: 0, dueDate: "", bill: "", lang: "Tamil", ...more });
  const before = JSON.stringify(s.data);
  const good = Array.from({ length: 30 }, (_, i) => row("C" + i, { due: 1000 * i, dueDate: dayOf(1), bill: i ? "OLD-" + i : "" }));
  for (const [bad, why] of [
    [row("Regular"), /Row 31: This customer is already saved/], [row("c1"), /Row 31: This name is in the file twice/],
    [row("Z", { due: 5, dueDate: "2026-02-31", bill: "Q" }), /Row 31: Invalid date/], [row("Z", { due: 1.5, dueDate: dayOf(1), bill: "Q" }), /Row 31: /],
    [row("Z", { due: 5, dueDate: dayOf(1), bill: "OLD-3" }), /Row 31: This bill number is already used/], [row("Z", { limit: -1 }), /Row 31: /],
  ])
    await assert.rejects(s.run("importCustomers", { rows: [...good, bad] }), why);
  assert.equal(JSON.stringify(s.data), before);
  for (const role of ["cashier", "deputy", "driver"])
    await assert.rejects(s.run("importCustomers", { rows: good }, s.who[role]), /role/);
  await assert.rejects(s.run("importCustomers", { rows: good }, s.who.owner, { event: { offline: true } }), /connection/);
  await assert.rejects(s.run("importCustomers", { rows: [] }), /no customers/);
  const done = await s.run("importCustomers", { rows: good });
  assert.equal(done.status, "posted");
  assert.equal(Object.keys(s.data.customers).length, 31);
  assert.equal(dues(s.data, dayOf(1)).reduce((n, x) => n + x.due, 0), good.reduce((n, x) => n + x.due, 0));
  assert.equal(statementOf(s.data, "C5").lines[0].kind, "old");
  assert.deepEqual([salesOn(s.data, dayOf(1)), creditGivenOn(s.data, dayOf(1)), s.drawer], [0, [], 0]);
  // The audit log has the totals. The rows themselves are kept once, out of the daily syncs.
  const event = s.data.events[done.id];
  assert.deepEqual(event.p, { customers: 30, due: good.reduce((n, x) => n + x.due, 0) });
  assert.equal(s.data.evidence[done.id].rows.length, 30);
  assert(JSON.stringify(event).length < 500);
  // The same file twice, for example after a lost signal, saves once.
  await assert.rejects(s.run("importCustomers", { rows: good }), /Row 1: This customer is already saved/);
  assert.equal((await s.run("importCustomers", { rows: good }, s.who.owner, { event: { id: done.id } })).status, "posted");
  await assert.rejects(s.run("importCustomers", { rows: good.slice(1) }, s.who.owner, { event: { id: done.id } }), /identity/);
});
test("the four lists have every row, exact rupees, and are safe to open in Excel", async () => {
  const s = await shop();
  await s.run("customer", { customer: '=HYPERLINK("x")', limit: 100, phone: "9876500002" });
  const b = await s.bill(5, { customer: "Regular", payLater: true, paid: 100050 });
  await s.cash(200000, { mode: "UPI", bankRef: "77", target: b.load });
  const list = (kind) => exportList(kind, s.data, dayOf(1), false).map((r) => r.join("|"));
  assert.equal(list("customers").length, 3);
  assert(list("customers").includes("Regular|9000000000|5000.00|Tamil|3999.50|0.00"), list("customers").join("\n"));
  assert.match(list("bills")[1], /^VB-000001\|2026-12-07\|Regular\|Site\|Sand · 5 unit\|5000\.00\|1000\.50\|3999\.50\|2026-12-14\|Partial\|cashier$/);
  assert.deepEqual(list("payments").slice(1).map((x) => x.split("|").slice(3, 7)), [["Cash", "1000.50", "", "Verified"], ["UPI", "2000.00", "77", "Not verified"]]);
  assert.match(list("dues")[1], /^Regular\|9000000000\|3999\.50\|3999\.50\|0\.00\|0\.00\|0\.00\|0\.00\|2000\.00\|\|2026-12-07$/);
  const text = csvText(exportList("customers", s.data, dayOf(1), false));
  assert.equal(text.codePointAt(0), 0xfeff, "Excel shows Tamil letters");
  assert(text.includes(`"'=HYPERLINK(""x"")"`), text);
  assert(text.includes("\r\n"));
  // A list that was downloaded can be read again, with the same names and limits.
  const other = await shop();
  other.data.customers = {};
  const back = read(other, text);
  assert.deepEqual(back.rows.map((x) => [x.value.customer, x.value.limit, x.problems.length]).sort(), [['=HYPERLINK("x")', 100, 0], ["Regular", 500000, 0]]);
  // Every heading is in Tamil too.
  for (const kind of ["customers", "bills", "payments", "dues"])
    assert(!/[A-Za-z]{4}/.test(exportList(kind, s.data, dayOf(1), true)[0].join()), kind);
});

test("the home page shows the newest real bills, not old dues that were typed in today", async () => {
  const s = await shop();
  await s.bill(1, { customer: "Regular", payLater: true, load: "FIRST" });
  await s.bill(1, { customer: "Regular", payLater: true, load: "SECOND" });
  await s.run("importCustomers", {
    rows: Array.from({ length: 6 }, (_, i) => ({ customer: "Listed " + i, phone: "", limit: null, due: 500, dueDate: dayOf(1), bill: "OLD-" + i, lang: "Tamil" })),
  });
  await s.run("opening", { kind: "Customer due", ref: "OLD-X", subject: "Regular", amount: 50000, dueDate: dayOf(1), ownerSign: "x", accountant: "y" });
  assert.deepEqual(recentBills(s.data).map((b) => b.id), ["SECOND", "FIRST"]);
  s.goTo(2);
  await s.bill(1, { customer: "Regular", payLater: true, load: "A-NEXT-DAY" });
  assert.deepEqual(recentBills(s.data).map((b) => b.id), ["A-NEXT-DAY", "SECOND", "FIRST"]);
});

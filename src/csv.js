// Lists as CSV files, for Excel or another spreadsheet. Money in a file is in rupees.
import { importProblems, languages, maxImport } from "../functions/ledger.js";
import { billsOf, billStatus } from "./bills.js";
import { itemText, optionsTa } from "./forms.js";
import { personName } from "./names.js";
import { dues } from "./reminders.js";
import { statementOf } from "./statement.js";

const columns = {
  customer: ["Name", "பெயர்"],
  phone: ["Phone", "தொலைபேசி"],
  limit: ["Credit limit", "கடன் வரம்பு"],
  due: ["Old due", "பழைய நிலுவை"],
  dueDate: ["Due date", "கெடு தேதி"],
  bill: ["Bill number", "பில் எண்"],
  lang: ["Language", "மொழி"],
};
// Splits the text into rows of cells. A cell in quotes can hold commas, quotes and new lines.
function cells(text) {
  const first = text.split(/\r?\n/, 1)[0],
    mark = [",", ";", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0],
    rows = [];
  let row = [],
    cell = "",
    quoted = false,
    line = 1;
  const endCell = () => (row.push(cell.trim()), (cell = ""));
  const endRow = () => {
    endCell();
    if (row.some(Boolean)) rows.push({ line: row.line, cells: row });
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    row.line ??= line;
    if (c === "\n") line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') (cell += c), i++;
      else quoted = false;
    } else if (c === '"' && !cell.trim()) (quoted = true), (cell = "");
    else if (c === mark) endCell();
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  row.line ??= line;
  endRow();
  return rows;
}
const plain = (v) => v.trim().toLowerCase().replace(/\s+/g, " ");
// "₹1,25,000.50" in paise. Null when it is not an amount.
function amount(v) {
  const digits = v.replace(/₹|rs\.?|[,\s]/gi, "");
  if (!digits) return 0;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(digits)) return null;
  const [whole, part = ""] = digits.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}
// 5/11/2026 and 05-11-2026 are the day first, as dates are written in India.
function isoDate(v) {
  const [, d, m, y] = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v) || [];
  return d ? [y, m.padStart(2, "0"), d.padStart(2, "0")].join("-") : v;
}
const badAmount = "Enter the amount in rupees, like 12500 or 12500.50",
  resave = "Save the file as “CSV UTF-8” and choose it again";
// Reads a customer list. Nothing is saved here: each row comes back with its problems.
export function readImport(bytes, data, today) {
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { error: resave };
  }
  const [head, ...body] = cells(text),
    at = {};
  for (const [i, title] of (head?.cells || []).entries())
    for (const [field, names] of Object.entries(columns))
      if (names.some((n) => plain(n) === plain(title))) at[field] ??= i;
  if (at.customer == null) return { error: "The first line must have the headings of the example file" };
  if (!body.length) return { error: "The file has no customers" };
  if (body.length > maxImport) return { error: "Use a file with up to 500 customers" };

  const customers = Object.values(data.customers),
    bills = Object.values(data.loads).map((l) => l.bill),
    digits = (v) => String(v || "").replace(/\D/g, "").slice(-10),
    phones = new Set(customers.map((c) => digits(c.phone)).filter(Boolean));
  let next = Math.max(0, ...bills.map((b) => Number(/^OLD-(\d+)$/i.exec(b)?.[1] || 0)));
  const rows = body.map(({ line, cells: row }) => {
    const get = (field) => (at[field] == null ? "" : (row[at[field]] || "").replace(/^'(?=[=+\-@])/, "")),
      problems = [],
      warnings = [],
      money = (field) => {
        const n = amount(get(field));
        if (n === null) problems.push(badAmount);
        return n || 0;
      };
    const due = money("due"),
      typed = get("lang"),
      value = {
        customer: get("customer"),
        phone: get("phone"),
        limit: get("limit") ? money("limit") : null,
        due,
        dueDate: due ? isoDate(get("dueDate")) || today : "",
        bill: due ? get("bill") || "OLD-" + ++next : "",
        lang: languages.find((x) => [x, optionsTa[x]].some((n) => plain(n) === plain(typed))) || typed || languages[0],
      };
    // Excel writes "?" for Tamil letters when the file is not saved as UTF-8.
    if (/^[?\s]+$/.test(value.customer)) problems.push(resave);
    if (due && !get("dueDate")) warnings.push("No due date. Today is used");
    const phone = digits(value.phone);
    if (phone && phones.has(phone)) warnings.push("Another customer has this phone number");
    phones.add(phone);
    return { line, value, problems, warnings };
  });
  importProblems(rows.map((r) => r.value), customers, bills).forEach((found, i) => {
    rows[i].problems = [...new Set([...rows[i].problems, ...found])];
  });
  return { rows, due: rows.reduce((n, r) => n + r.value.due, 0) };
}
const rupeeText = (paise) => (paise / 100).toFixed(2);
export const template = (ta) =>
  csvText([
    Object.values(columns).map((x) => x[ta ? 1 : 0]),
    ["Example Builders", "9000000001", "50000", "12500.50", "15/01/2027", "", ta ? optionsTa.English : "English"],
    ["எடுத்துக்காட்டு கடை", "9000000002", "", "", "", "", ta ? optionsTa.Tamil : "Tamil"],
  ]);
// A cell that starts with = + - or @ would run as a formula in Excel, so it gets a ' first.
export const csvText = (rows) =>
  "\ufeff" +
  rows
    .map((row) =>
      row
        .map((v) => {
          let text = String(v ?? "");
          if (/^[=+\-@\t]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = "'" + text;
          return /[",;\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
        })
        .join(","),
    )
    .join("\r\n") +
  "\r\n";
export const lists = {
  customers: ["Customers", "வாடிக்கையாளர்கள்"],
  bills: ["Bills", "பில்கள்"],
  payments: ["Payments", "பணம் பெற்றவை"],
  dues: ["Dues", "நிலுவைகள்"],
};
// One list as rows of text. The first row has the headings.
export function exportList(kind, data, today, ta) {
  const t = (en, tm) => (ta ? tm : en),
    title = (field) => columns[field][ta ? 1 : 0],
    who = (id) => data.customers[id]?.name || id,
    by = (id) => (id ? personName(data, id, ta) : ""),
    option = (v) => (ta ? optionsTa[v] || v : v),
    byTime = (a, b) => a.day.localeCompare(b.day) || (a.at || 0) - (b.at || 0);
  if (kind === "customers")
    return [
      [title("customer"), title("phone"), title("limit"), title("lang"), t("Balance due", "நிலுவை"), t("Advance", "முன்பணம்")],
      ...Object.values(data.customers).map((c) => {
        const { balance } = statementOf(data, c.id);
        return [
          c.name || c.id, c.phone || "", rupeeText(c.limit || 0), option(c.lang || languages[0]),
          rupeeText(Math.max(0, balance)), rupeeText(Math.max(0, -balance)),
        ];
      }),
    ];
  if (kind === "bills")
    return [
      [title("bill"), t("Date", "தேதி"), t("Customer", "வாடிக்கையாளர்"), t("Site", "இடம்"), t("Items", "பொருட்கள்"),
        t("Total", "மொத்தம்"), t("Paid", "செலுத்தியது"), t("Remaining", "மீதி"), title("dueDate"), t("Status", "நிலை"), t("Made by", "பில் போட்டவர்")],
      ...billsOf(data).sort(byTime).map((b) => [
        b.bill, b.day, who(b.customer), b.site || "", b.lines.map((x) => itemText(x, ta)).join(" + "),
        rupeeText(b.total), rupeeText(b.cancelled ? 0 : b.total - b.due), rupeeText(b.due), b.dueDate,
        ta ? statusTa[billStatus(data, b)] : billStatus(data, b), by(b.by),
      ]),
    ];
  if (kind === "payments")
    return [
      [t("Receipt", "ரசீது"), t("Date", "தேதி"), t("Customer", "வாடிக்கையாளர்"), t("Received by", "பெற்ற முறை"), t("Amount", "தொகை"),
        t("Reference", "யூபிஐ / வங்கி எண்"), t("Status", "நிலை"), t("For bill", "எந்த பில்"), t("Collector", "வசூலித்தவர்")],
      ...Object.values(data.receipts).sort(byTime).map((r) => {
        const status = r.notReceived ? "Not received" : r.reversed ? "Cancelled" : r.verified ? "Verified" : "Not verified";
        return [
          r.book + "-" + r.serial, r.day, who(r.customer), option(r.mode), rupeeText(r.amount), r.bankRef || "",
          ta ? statusTa[status] : status,
          [...new Set(Object.keys(r.allocations).map((id) => data.loads[id]).filter(Boolean).map((l) => l.bill))].join(" + "),
          by(r.collector),
        ];
      }),
    ];
  return [
    [title("customer"), title("phone"), t("Total due", "மொத்த நிலுவை"), t("Not due", "கெடு ஆகவில்லை"), t("1–30 days late", "1–30 நாள் தாமதம்"),
      t("31–60 days late", "31–60 நாள் தாமதம்"), t("61–90 days late", "61–90 நாள் தாமதம்"), t("Over 90 days late", "90 நாளுக்கு மேல்"),
      t("Being verified", "சரிபார்ப்பில் உள்ளது"), t("Promised date", "வாக்குறுதி தேதி"), t("Last payment", "கடைசி பணம்")],
    ...dues(data, today).map((x) => [
      x.name, x.phone, rupeeText(x.due), ...x.parts.map(rupeeText), rupeeText(x.checking), x.promise, x.last?.day || "",
    ]),
  ];
}
const statusTa = {
  Paid: "செலுத்தியது",
  Partial: "பகுதி",
  Due: "நிலுவை",
  Cancelled: "ரத்து",
  Verified: "சரிபார்த்தது",
  "Not verified": "சரிபார்க்கவில்லை",
  "Not received": "வரவில்லை",
};

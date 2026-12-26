// Who owes what, whom to remind today, and the words of each WhatsApp message.
// All amounts come from the ledger. Nothing here sends anything: the owner sends the message.
import { languages } from "../functions/ledger.js";
import { billOf, billsOf, rupees, unverified, waitingBills } from "./bills.js";
import { optionsTa } from "./forms.js";
const add = (list, field) => list.reduce((n, x) => n + x[field], 0);
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const nextDay = (day) => new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
// The last day of each column: not due, 1-30, 31-60, 61-90 and more than 90 days late.
const steps = [0, 30, 60, 90, Infinity];
// Older bills can have loads with different dates under one number. The first unpaid date counts.
const dueDateOf = (bill) =>
  bill.lines.filter((l) => l.due > 0).map((l) => l.dueDate).sort()[0] || bill.dueDate;
// Bank money the customer says is paid and nobody has found in the bank yet.
function checkingOf(data, customer) {
  const waiting = new Set(waitingBills(data).map((w) => w.details.load));
  return unverified(data).filter((r) => r.customer === customer && !waiting.has(r.target));
}
function duesOf(data, customer, bills, today) {
  const c = data.customers[customer] || { id: customer },
    parts = [0, 0, 0, 0, 0];
  const unpaid = bills
    .map((b) => ({ ...b, dueDate: dueDateOf(b) }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.bill.localeCompare(b.bill, "en", { numeric: true }));
  for (const b of unpaid) {
    b.days = Math.max(0, daysBetween(b.dueDate, today));
    parts[steps.findIndex((last) => b.days <= last)] += b.due;
  }
  const due = add(unpaid, "due");
  return {
    id: customer,
    name: c.name || customer,
    phone: c.phone || "",
    bills: unpaid,
    parts,
    due,
    late: due - parts[0],
    // How late the oldest bill is.
    days: unpaid[0]?.days || 0,
    checking: Math.min(due, add(checkingOf(data, customer), "amount")),
    promise: c.promise || "",
    // A promise holds back the reminders until its day is over. It changes nothing else.
    paused: !!c.promise && c.promise >= today,
    reminded: c.reminded || "",
    last: Object.values(data.receipts)
      .filter((r) => r.customer === customer && !r.reversed)
      .sort((a, b) => a.day.localeCompare(b.day) || (a.at || 0) - (b.at || 0) || a.seq - b.seq)
      .at(-1),
  };
}
// Everyone who owes money. The oldest dues come first, and then the largest amount.
export function dues(data, today) {
  const owed = new Map();
  for (const b of billsOf(data))
    if (b.due > 0) owed.set(b.customer, [...(owed.get(b.customer) || []), b]);
  const oldest = (x) => x.parts.findLastIndex((n) => n > 0);
  return [...owed]
    .map(([customer, bills]) => duesOf(data, customer, bills, today))
    .sort((a, b) => oldest(b) - oldest(a) || b.late - a.late || b.due - a.due || a.name.localeCompare(b.name));
}
// Each customer is listed once, for the bill that is most urgent.
export function reminders(list, today) {
  const active = list.filter((x) => !x.paused),
    first = (x) => x.bills[0].dueDate;
  return {
    overdue: active.filter((x) => first(x) < today),
    today: active.filter((x) => first(x) === today),
    tomorrow: active.filter((x) => first(x) === nextDay(today)),
  };
}

// WhatsApp needs the country code. Ten digits are an Indian number without it.
export function whatsappNumber(phone) {
  let digits = String(phone || "").replace(/\D/g, "").replace(/^00/, "");
  if (digits.length === 11 && digits[0] === "0") digits = digits.slice(1);
  if (digits.length === 10) return "91" + digits;
  return digits.length > 10 && digits.length <= 15 ? digits : "";
}
export function whatsappLink(phone, text) {
  const number = whatsappNumber(phone);
  return number && `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

const dated = (day) => day.split("-").reverse().join("-");
// WhatsApp opens the message from a link, so a very long list is cut and added up instead.
const mostBills = 10;
export function messageFor(data, { kind, ref, customer }, { today, shop, phone }) {
  const receipt = kind === "paid" ? data.receipts[ref] : null,
    load = ["bill", "cancelled"].includes(kind) ? data.loads[ref] : null,
    bill = load && billOf(data, load),
    id = customer || receipt?.customer || load?.customer,
    c = data.customers[id];
  const problem = (text) => ({ problem: text, customer: id });
  if (["bill", "cancelled"].includes(kind)) {
    if (!bill) return problem("This is not a bill yet. Wait for the owner’s approval");
    if (kind === "bill" && bill.cancelled) return problem("This bill is cancelled");
    if (kind === "cancelled" && !bill.cancelled) return problem("This bill is not cancelled");
    if (kind === "cancelled" && !openedBefore(bill)) return problem("This bill was not opened in WhatsApp before");
  }
  if (!c) return problem("Choose a saved customer");
  if (receipt?.reversed) return problem("This receipt was reversed");
  const row = duesOf(data, id, billsOf(data).filter((b) => b.customer === id && b.due > 0), today);
  if (kind === "due" && !row.due) return problem("This customer has nothing due");

  // Both translations use the same ledger snapshot and the same list of bills.
  const listed = row.bills.slice(0, mostBills),
    rest = row.bills.slice(mostBills),
    bills = bill ? [bill] : listed,
    lang = languages.includes(c.lang) ? c.lang : languages[0],
    details = { kind, shop, phone, today, receipt, bill, row, listed, rest, data, id },
    texts = Object.fromEntries(languages.map((language) => [language, renderMessage(details, language)]));
  return {
    customer: id,
    name: row.name,
    phone: whatsappNumber(row.phone),
    lang,
    paused: row.paused && row.promise,
    bills: bills.map((b) => b.id),
    texts,
    text: texts[lang],
  };
}

function renderMessage({ kind, shop, phone, today, receipt, bill, row, listed, rest, data, id }, lang) {
  const t = (en, ta) => (lang === "English" ? en : ta),
    way = (mode) => t(mode === "Bank" ? "bank" : mode, optionsTa[mode]);
  const billLines = (b) => [
    `${t("Total", "மொத்தம்")}: ${rupees(b.total)}`,
    `${t("Paid", "செலுத்தியது")}: ${rupees(b.total - b.due)}`,
    `${t("Remaining", "மீதி")}: ${rupees(b.due)}`,
    b.due > 0 && `${t("Due date", "கெடு தேதி")}: ${dated(dueDateOf(b))}`,
  ];
  // One bill has a line for each figure. Several bills take two lines each.
  const late = (b) => b.days > 0 && ` (${b.days === 1 ? t("1 day late", "1 நாள் தாமதம்") : t(`${b.days} days late`, `${b.days} நாள் தாமதம்`)})`;
  const list =
    row.bills.length === 1
      ? [
          `${t("Bill number", "பில் எண்")}: ${listed[0].bill}`,
          ...billLines(listed[0]).map((line, i) => (i === 3 ? line + (late(listed[0]) || "") : line)),
        ]
      : [
          ...listed.flatMap((b, i) => [
            `${i + 1}. ${b.bill} · ${t("Due", "கெடு")} ${dated(b.dueDate)}${late(b) || ""}`,
            `${t("Total", "மொத்தம்")} ${rupees(b.total)}, ${t("Paid", "செலுத்தியது")} ${rupees(b.total - b.due)}, ${t("Remaining", "மீதி")} ${rupees(b.due)}`,
          ]),
          rest.length > 0 && t(`${rest.length} more bills`, `மேலும் ${rest.length} பில்கள்`) + ": " + rupees(add(rest, "due")),
          `${t("Total remaining", "மொத்த நிலுவை")}: ${rupees(row.due)}`,
        ];
  const checking = row.checking > 0 && `${t("Being verified", "சரிபார்ப்பில் உள்ளது")}: ${rupees(row.checking)}`;
  let body;
  if (kind === "cancelled") {
    body = [
      t(`This bill is cancelled: ${bill.bill} (${rupees(bill.total)}).`, `இந்த பில் ரத்து செய்யப்பட்டது: ${bill.bill} (${rupees(bill.total)}).`),
      t("If you got a message about it, please ignore it.", "அதைப் பற்றிய செய்தி வந்திருந்தால், பொருட்படுத்த வேண்டாம்."),
    ];
  } else if (kind === "bill") {
    const mine = checkingOf(data, id).filter((r) => bill.lines.some((l) => l.id === r.target)),
      amount = Math.min(bill.due, add(mine, "amount"));
    body = [
      t("Thank you for choosing us. Your bill:", "எங்களைத் தேர்ந்தெடுத்ததற்கு நன்றி. உங்கள் பில்:"),
      "",
      `${t("Bill number", "பில் எண்")}: ${bill.bill}`,
      ...billLines(bill),
      amount > 0 && `${t("Being verified", "சரிபார்ப்பில் உள்ளது")} (${way(mine[0].mode)}): ${rupees(amount)}`,
      row.due > bill.due && `${t("Total remaining on all bills", "எல்லா பில்களின் மொத்த நிலுவை")}: ${rupees(row.due)}`,
    ];
  } else if (kind === "paid") {
    const sum = rupees(receipt.amount);
    body = [
      receipt.verified
        ? t(`Thank you. We received ${sum} on ${dated(receipt.day)}.`, `நன்றி. ${dated(receipt.day)} அன்று ${sum} பெற்றுக்கொண்டோம்.`)
        : t(`Thank you. Your ${way(receipt.mode)} payment of ${sum} is being verified.`, `நன்றி. உங்கள் ${way(receipt.mode)} பணம் ${sum} சரிபார்ப்பில் உள்ளது.`),
      `${t("Receipt number", "ரசீது எண்")}: ${receipt.book}-${receipt.serial}`,
      "",
      row.due ? `${t("New balance", "புதிய நிலுவை")}: ${rupees(row.due)}` : t("Nothing is due now.", "இப்போது நிலுவை எதுவும் இல்லை."),
      checking,
      ...(row.due ? ["", ...list] : []),
    ];
  } else {
    const [first] = row.bills;
    const intro = row.paused
      ? [t(`Thank you for telling us that you will pay on ${dated(row.promise)}. Your balance:`, `${dated(row.promise)} அன்று செலுத்துவதாகச் சொன்னதற்கு நன்றி. உங்கள் நிலுவை:`)]
      : row.late > 0
        ? [
            t(`${rupees(row.late)} is past the due date.`, `${rupees(row.late)} கெடு தேதியைத் தாண்டிவிட்டது.`),
            !!row.promise && t(`The date you promised, ${dated(row.promise)}, has passed.`, `நீங்கள் சொன்ன தேதி ${dated(row.promise)} கடந்துவிட்டது.`),
            t("Please pay it now, or tell us the date you will pay.", "தயவுசெய்து இப்போது செலுத்தவும், அல்லது செலுத்தும் தேதியைச் சொல்லவும்."),
          ]
        : [
            t("This is a friendly reminder.", "இது ஒரு அன்பான நினைவூட்டல்."),
            first.dueDate === today
              ? t("Your payment is due today.", "பணம் செலுத்த வேண்டிய நாள் இன்று.")
              : first.dueDate === nextDay(today)
                ? t("Your payment is due tomorrow.", "பணம் செலுத்த வேண்டிய நாள் நாளை.")
                : t(`Your payment is due on ${dated(first.dueDate)}.`, `பணம் செலுத்த வேண்டிய நாள் ${dated(first.dueDate)}.`),
          ];
    body = [...intro, "", ...list, checking, "", t("If you have already paid, please tell us.", "ஏற்கெனவே செலுத்தியிருந்தால் எங்களுக்குத் தெரிவிக்கவும்.")];
  }
  const text = [
    shop,
    t("Dear ", "வணக்கம் ") + row.name + ",",
    ...body,
    "",
    t("Thank you.", "நன்றி."),
    phone && `${t("Phone", "தொலைபேசி")}: ${phone}`,
  ];
  return text.filter((x) => x != null && x !== false).filter((x, i, all) => x || all[i - 1]).join("\n");
}

// Keep every original audit event. Count one reminder per customer and day,
// with distinct records for individual bills, receipts and cancellations.
export const reminderKey = (day, p) =>
  JSON.stringify([day, p.customer, p.kind, p.kind === "due" ? "" : p.ref || p.bills?.[0]]);

export function reminderRows(events) {
  const rows = [], groups = new Map();
  for (const e of events) {
    if (e.type !== "reminder" || e.status !== "posted" || !languages.includes(e.p.lang)) {
      rows.push(e);
      continue;
    }
    const key = reminderKey(e.day, e.p);
    if (!groups.has(key)) {
      const row = { ...e, opened: {} };
      groups.set(key, row);
      rows.push(row);
    }
    const row = groups.get(key);
    row.opened[e.p.lang] = Math.max(row.opened[e.p.lang] || 0, e.openedAt ?? e.at);
    row.at = Math.max(row.at, e.at);
  }
  return rows;
}
// The owner opened a message that had this bill in it.
export const openedBefore = (bill) => bill.lines.some((l) => l.messaged);
export const cancelToTell = (bill) =>
  bill.cancelled && openedBefore(bill) &&
  !bill.lines.some((l) => l.cancelTold && (!l.cancelLanguages || languages.every((lang) => l.cancelLanguages.includes(lang))));

// What the screens show about credit and unverified money. The rules are in the ledger.
import {
  advanceFor,
  businessDay,
  creditAllowed,
  creditFor,
  deliveryState,
  jcbWork,
  openDays,
  saleTotal,
} from "../functions/ledger.js";
const rows = (data, table) => Object.values(data[table] || {});
const ofCustomer = (data, table, id) => rows(data, table).filter((x) => x.customer === id);
const total = (list, field) => list.reduce((n, l) => n + (l[field] || 0), 0);
// One row for a whole bill. Its money is on the first item, and older bills can have several
// loads that were billed separately under one number, so the amounts are added up.
const billRow = (lines) => ({
  ...(lines.find((l) => !l.part) || lines[0]),
  lines: lines.sort((a, b) => (a.line || 0) - (b.line || 0)),
  total: total(lines, "total"),
  due: total(lines, "due"),
});
export const billOf = (data, load) =>
  billRow(ofCustomer(data, "loads", load.customer).filter((l) => l.bill === load.bill));
export function billsOf(data) {
  const bills = new Map();
  for (const l of rows(data, "loads")) {
    const id = l.bill + "|" + l.customer;
    if (bills.has(id)) bills.get(id).push(l);
    else bills.set(id, [l]);
  }
  return [...bills.values()].map(billRow);
}
// The state of the whole bill, asked with the bill or with any of its items.
export function billStatus(data, load) {
  const bill = load.lines ? load : billOf(data, load);
  if (bill.cancelled) return "Cancelled";
  if (deliveryFor(data, bill) !== "clear") return "Not verified";
  return bill.due === 0 ? "Paid" : bill.due < bill.total ? "Partial" : "Due";
}
export const daysFrom = (n) => businessDay(new Date(Date.now() + n * 86400000));
export const findCustomer = (data, typed) => {
  const wanted = String(typed || "").trim().toLowerCase();
  return rows(data, "customers").find((c) => (c.name || c.id).toLowerCase() === wanted);
};
export const rupees = (v) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: v % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format((v || 0) / 100);
const paise = (v) => Math.round(Number(v || 0) * 100);
const thousandths = (v) => Math.round(Number(v || 0) * 1000);
// One item as it is typed, in the ledger's units.
export const typedItem = (x) => ({ rate: paise(x.rate), quantity: thousandths(x.quantity) });
const isJcb = (v) => "minutes" in v;
function jcbTotal(v) {
  const numbers = Object.fromEntries(
    ["minutes", "breaks", "distance", "travelMinutes"].map((k) => [k, Number(v[k] || 0)]),
  );
  try {
    return jcbWork({ ...numbers, method: v.method, rate: paise(v.rate), travelRate: paise(v.travelRate) }).total;
  } catch {
    return 0; // Not filled in yet.
  }
}
// The first item is on the form itself. "added" holds the others.
export const billTotal = (v) =>
  isJcb(v)
    ? jcbTotal(v)
    : saleTotal({
        items: [v, ...(v.added || [])].map(typedItem),
        delivery: paise(v.delivery),
        tax: paise(v.tax),
      });
// The money on the bill being typed: what is paid, what is not, and who may allow the rest.
export function billMoney(v, data) {
  const total = billTotal(v),
    cash = paise(v.paid),
    digital = paise(v.digital),
    customer = isJcb(v) ? data.customers[v.customer] : findCustomer(data, v.customer),
    id = customer?.id,
    advance = customer
      ? Math.min(total, advanceFor(ofCustomer(data, "receipts", id), v.load))
      : 0,
    unpaid = Math.max(0, total - cash - digital - advance),
    shop = data.settings.shop || {},
    credit = creditFor(
      customer || { limit: shop.newLimit },
      ofCustomer(data, "loads", id),
      ofCustomer(data, "reservations", id),
      businessDay(),
    );
  // Above the limit, or an old bill is not paid. It stops nothing, unless the owner wants to be asked.
  const warn = unpaid > 0 && !v.reserve && !creditAllowed(credit, unpaid);
  return {
    total,
    cash,
    digital,
    advance,
    unpaid,
    credit,
    needsPhone: unpaid > 0 && !customer?.phone && !customer?.hasPhone,
    warn,
    needsOwner: warn && !!shop.askOwner,
    // Bank money may leave the shop as credit only when the limit covers it as well.
    holdsDelivery: !isJcb(v) && digital > 0 && !creditAllowed(credit, unpaid + digital),
  };
}
export const deliveryFor = (data, load) =>
  deliveryState(
    load,
    {
      customer: data.customers[load.customer],
      loads: ofCustomer(data, "loads", load.customer),
      receipt: data.receipts[load.awaiting],
      reservations: ofCustomer(data, "reservations", load.customer),
    },
    businessDay(),
  );
// The credit given on one day, newest first. A cancelled bill gives none.
export const creditGivenOn = (data, day) =>
  rows(data, "loads")
    .filter((l) => l.day === day && l.granted > 0 && !l.cancelled)
    .map((l) => ({ id: l.id, bill: l.bill, customer: l.customer, amount: l.granted, dueDate: l.dueDate, by: l.by, at: l.at }))
    .sort((a, b) => b.at - a.at);
export const unverified = (data) =>
  rows(data, "receipts").filter((r) => !r.verified && !r.reversed);
export const waitingBills = (data) =>
  rows(data, "approvals").filter((w) => w.status === "waiting");
export const waitingFor = (data, receipt) =>
  receipt.target && waitingBills(data).find((w) => w.details.load === receipt.target);
export const daysNotClosed = (data) => openDays(rows(data, "days"), businessDay());
// Days are closed in order, so the oldest open one comes first.
export const closingDay = (data) =>
  daysNotClosed(data)[0] || data.settings.activeDay?.day || businessDay();

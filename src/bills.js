// What the screens show about credit and unverified money. The rules are in the ledger.
import {
  advanceFor,
  bankNumber,
  businessDay,
  creditAllowed,
  creditFor,
  deliveryState,
  holdsDelivery,
  isOldBalance,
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
// The newest bills for the home page. Old dues that were typed in or imported are not new bills.
export const recentBills = (data, count = 5) =>
  billsOf(data)
    .filter((b) => !isOldBalance(b))
    .reverse()
    .sort((a, b) => b.day.localeCompare(a.day) || (b.at || 0) - (a.at || 0))
    .slice(0, count);
// The state of the whole bill, asked with the bill or with any of its items.
export function billStatus(data, load) {
  const bill = load.lines ? load : billOf(data, load);
  if (bill.cancelled) return "Cancelled";
  if (["hold", "warn"].includes(deliveryFor(data, bill))) return "Not verified";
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
    holdsDelivery: !isJcb(v) && digital > 0 && holdsDelivery(shop),
  };
}
export const deliveryFor = (data, load) =>
  deliveryState(
    load,
    {
      loads: ofCustomer(data, "loads", load.customer),
      receipts: ofCustomer(data, "receipts", load.customer),
    },
    data.settings.shop,
  );
// The credit given on one day, newest first. A cancelled bill gives none.
export const creditGivenOn = (data, day) =>
  rows(data, "loads")
    .filter((l) => !l.cancelled)
    .flatMap((l) => {
      // A later credit release covers only the balance above the original grant.
      // Keep the two portions separate so the same debt is never shown twice.
      const row = (amount, dueDate, by, at, due) => ({
        id: l.id, bill: l.bill, customer: l.customer, amount, dueDate, by, at,
        stillToPay: Math.min(amount, due),
      });
      return [
        l.day === day && l.granted > 0 && row(l.granted, l.dueDate, l.by, l.at, l.due),
        // Bank money that was allowed on credit later. It is credit only while it is not paid.
        l.release && l.due > (l.granted || 0) && businessDay(new Date(l.release.at)) === day &&
          row(l.release.amount, l.release.dueDate, l.release.by, l.release.at, l.due - (l.granted || 0)),
      ];
    })
    .filter(Boolean)
    .sort((a, b) => b.at - a.at);
// An earlier payment with the same UPI or Bank number, sent or still waiting on this phone.
export function usedNumber(data, queue, typed) {
  const ref = bankNumber(typed);
  if (!ref) return undefined;
  return (
    rows(data, "receipts").find((r) => !r.reversed && bankNumber(r.bankRef) === ref) ||
    queue.find((e) => e.state !== "rejected" && bankNumber(e.p.bankRef) === ref)
  );
}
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

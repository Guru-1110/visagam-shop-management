// What the screens show about credit and unverified money. The rules are in the ledger.
import {
  advanceFor,
  businessDay,
  creditAllowed,
  creditFor,
  deliveryState,
  openDays,
} from "../functions/ledger.js";
const rows = (data, table) => Object.values(data[table] || {});
const ofCustomer = (data, table, id) => rows(data, table).filter((x) => x.customer === id);
export const daysFrom = (n) => businessDay(new Date(Date.now() + n * 86400000));
export const findCustomer = (data, typed) => {
  const wanted = String(typed || "").trim().toLowerCase();
  return rows(data, "customers").find((c) => (c.name || c.id).toLowerCase() === wanted);
};
const paise = (v) => Math.round(Number(v || 0) * 100);
export const billTotal = (v) =>
  Math.round((paise(v.rate) * Math.round(Number(v.quantity || 0) * 1000)) / 1000) +
  paise(v.delivery) +
  paise(v.tax);
// The money on the bill being typed: what is paid, what is not, and who may allow the rest.
export function billMoney(v, data) {
  const total = billTotal(v),
    cash = paise(v.paid),
    digital = paise(v.digital),
    customer = findCustomer(data, v.customer),
    id = customer?.id,
    advance = customer
      ? Math.min(total, advanceFor(ofCustomer(data, "receipts", id), v.load))
      : 0,
    unpaid = Math.max(0, total - cash - digital - advance),
    credit = creditFor(
      customer || { limit: data.settings.shop?.newLimit },
      ofCustomer(data, "loads", id),
      ofCustomer(data, "reservations", id),
      businessDay(),
    );
  return {
    total,
    cash,
    digital,
    advance,
    unpaid,
    credit,
    needsPhone: unpaid > 0 && !customer?.phone && !customer?.hasPhone,
    needsOwner: unpaid > 0 && !v.reserve && !creditAllowed(credit, unpaid),
    // Bank money may leave the shop as credit only when the limit covers it as well.
    holdsDelivery: digital > 0 && !creditAllowed(credit, unpaid + digital),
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

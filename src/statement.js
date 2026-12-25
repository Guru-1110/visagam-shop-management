import { isOldBalance } from "../functions/ledger.js";
// A customer's statement: old dues, bills, payments and corrections, with the balance after each.
const rows = (data, table, customer) =>
  Object.values(data[table] || {}).filter((x) => x.customer === customer);
const add = (list, field) => list.reduce((n, x) => n + (x[field] || 0), 0);
// Entries made at the same moment: a bill comes before its payment, and corrections come last.
const order = ["old", "bill", "payment", "checking", "missing", "reversed", "refund", "writeoff", "cancelled"];
// Refunds and write-offs from before they had a date are shown on the day of the receipt or bill.
const dated = (list = [], total = 0, day) => {
  const rest = total - add(list, "amount");
  return rest ? [{ amount: rest, day }, ...list] : list;
};
export function statementOf(data, customer, from = "") {
  const all = [],
    bills = new Map();
  for (const l of rows(data, "loads", customer)) {
    const id = l.bill + "|" + l.day;
    bills.set(id, [...(bills.get(id) || []), l]);
  }
  for (const loads of bills.values()) {
    const [first] = loads.sort((a, b) => (a.line || 0) - (b.line || 0)),
      { bill, day, at } = first;
    all.push({ kind: isOldBalance(first) ? "old" : "bill", day, at, bill, loads, change: add(loads, "total") });
    for (const l of loads)
      for (const w of dated(l.writeOffs, l.writtenOff, day))
        all.push({ kind: "writeoff", day: w.day, at: w.at, bill, change: -w.amount });
    if (first.cancelled)
      all.push({ kind: "cancelled", day: first.cancelledOn, at: first.cancelledAt || Infinity, bill, change: add(loads, "writtenOff") - add(loads, "total") });
  }
  for (const r of rows(data, "receipts", customer)) {
    const line = { receipt: r, day: r.day, at: r.at, change: 0 };
    if (r.verified) all.push({ ...line, kind: "payment", change: -r.amount });
    // Money that nobody has found in the bank changes no balance.
    else all.push({ ...line, kind: r.reversed ? "missing" : "checking" });
    if (r.verified && r.reversed) all.push({ receipt: r, kind: "reversed", day: r.reversedOn, at: r.reversedAt || Infinity, change: r.amount });
    for (const x of dated(r.refunds, r.refunded, r.day))
      all.push({ receipt: r, kind: "refund", day: x.day, at: x.at, change: x.amount });
  }
  const time = (x) => x.at || 0;
  all.sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      (time(a) === time(b) ? order.indexOf(a.kind) - order.indexOf(b.kind) : time(a) - time(b)),
  );
  let balance = 0,
    opening = 0;
  const lines = [];
  for (const line of all) {
    balance += line.change;
    if (from && line.day < from) opening = balance;
    else lines.push({ ...line, balance });
  }
  return {
    lines,
    opening,
    balance,
    checking: rows(data, "receipts", customer).reduce((n, r) => n + (r.verified || r.reversed ? 0 : r.amount), 0),
  };
}

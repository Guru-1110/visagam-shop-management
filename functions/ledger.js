// The same posting rules drive the practice ledger and the transactional server.
export const roles = {
  renameCustomer: ["owner"],
  customer: ["owner"],
  opening: ["owner"],
  importCustomers: ["owner"],
  book: ["owner"],
  voidSlip: ["owner"],
  policy: ["owner"],
  reserveCredit: ["owner"],
  releaseCredit: ["owner"],
  sale: ["cashier", "owner"],
  receipt: ["driver", "cashier", "owner"],
  verify: ["owner", "deputy"],
  notReceived: ["owner", "deputy"],
  handover: ["owner", "deputy"],
  payout: ["owner", "cashier"],
  promise: ["owner", "cashier"],
  submitDevice: ["driver", "cashier", "owner", "deputy"],
  count: ["cashier", "owner", "deputy"],
  close: ["owner", "deputy"],
  correct: ["owner"],
  assignCollector: ["owner"],
  material: ["owner"],
  reserveStock: ["owner", "cashier"],
  releaseStock: ["owner"],
  trip: ["owner", "cashier"],
  deliver: ["owner", "cashier", "driver"],
  discrepancy: ["owner", "cashier", "driver"],
  adjust: ["owner"],
  worker: ["owner"],
  wage: ["owner"],
  jcb: ["owner", "cashier"],
  vehicle: ["owner"],
  hire: ["owner", "cashier"],
  vehicleCost: ["owner", "cashier"],
  messageRetry: ["owner"],
  refund: ["owner"],
  writeoff: ["owner"],
  cancelBill: ["owner"],
  reverseReceipt: ["owner"],
  approveBill: ["owner"],
  refuseBill: ["owner"],
  allowDelivery: ["owner", "deputy"],
  useAdvance: ["owner"],
  printed: ["owner", "deputy", "cashier", "driver"],
  reminder: ["owner"],
  returnStock: ["owner"],
  markBook: ["owner", "cashier", "driver"],
};
export function businessDay(time = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(time);
}
export const allTables = [
  "settings",
  "customers",
  "loads",
  "receipts",
  "refs",
  "days",
  "funds",
  "books",
  "reservations",
  "devices",
  "reviews",
  "events",
  "messages",
  "stock",
  "trips",
  "workers",
  "wages",
  "vehicles",
  "jobs",
  "hires",
  "suppliers",
  "payouts",
  "stockHolds",
  "members",
  "costs",
  "evidence",
  // Bills on credit that wait for the owner. They are not sales yet.
  "approvals",
];
export const emptyData = () =>
  Object.fromEntries(allTables.map((t) => [t, {}]));
export function memoryStore(data) {
  return {
    get: async (t, k) => data[t][k] ?? null,
    where: async (t, k, v) => Object.values(data[t]).filter((x) => x[k] === v),
    set: (t, k, v) => {
      data[t][k] = { ...v, id: k };
    },
    all: async (t) => Object.values(data[t]),
  };
}
export const maxItems = 20;
export const languages = ["Tamil", "English"];
// The items of a new bill. A bill with one item has them on the entry itself.
export const billItems = (p) => p.items || [p];
export const itemAmount = (x) => Math.round((x.rate * x.quantity) / 1000);
export const saleTotal = (p) =>
  billItems(p).reduce((n, x) => n + itemAmount(x), 0) + (p.delivery || 0) + (p.tax || 0);
// What JCB work costs. The form uses it too, to show the total before saving.
export function jcbWork(p) {
  const working = num(p.minutes) - num(p.breaks || 0),
    method = option(p.method, ["Free", "Flat", "Per km", "Per hour"]),
    times = { Flat: 1, "Per km": num(p.distance || 0), "Per hour": num(p.travelMinutes || 0) / 60 };
  const travelFee = method === "Free" ? 0 : Math.round(money(p.travelRate) * times[method]);
  return {
    working,
    travelFee,
    total: money(Math.max(0, Math.round((working * money(p.rate)) / 60)) + travelFee),
  };
}
// The machine's work record. It is saved when the work becomes a bill.
const jobOf = ({ phone, ...p }, id, day, { working, travelFee, total }) => ({
  ...p, id, day, working, travelFee, amount: total,
});
// A short code on the slip a customer gets before the bill has a number. The bill shows it too.
export const slipCode = (id) => id.replace(/[^0-9a-z]/gi, "").slice(0, 6).toUpperCase();
// The first is used until the owner chooses another.
export const printSizes = ["80 mm", "58 mm", "A4", "A5"];
// A cashier sees only what they typed. The day's cash would tell them what the count should be.
export function hideExpected(row) {
  if (row.status === "final") return;
  for (const field of ["cash", "expected", "variance"]) delete row[field];
  if (row.physical != null) row.counted = row.physical;
}
// The numbers of a receipt book that were skipped.
export const unusedSlips = (b) =>
  b.gaps ||
  Array.from({ length: Math.max(0, b.last - b.start + 1) }, (_, i) => b.start + i).filter((n) => !b.used[n]);
export const slipUsed = (b, n) =>
  b.gaps ? n >= b.start && n <= b.last && !b.gaps.includes(n) : !!b.used?.[n];
const driverTables = ["trips", "receipts", "books", "funds", "devices", "members", "events", "customers", "settings"],
  ownerTables = ["reviews", "wages", "costs"],
  neverSent = ["refs", "evidence", "messages"];
const pickFields = (row, fields) => Object.fromEntries(fields.map((k) => [k, row[k]]));
// The load on a driver's trip, and what the customer still owes for its bill.
const tripLoad = (row) =>
  pickFields(row, [
    "id", "customer", "site", "material", "quantity", "unit", "bill", "due", "total", "day",
    ...(row.part ? ["part", "line"] : []),
  ]);
const nameOnly = (c) => ({ id: c.id, name: c.name });
// Entries that tell what a worker earns. Others see that there was an entry, but not what it says.
const aboutWages = (e) => ["worker", "wage"].includes(e.type) || (e.type === "opening" && e.p?.kind === "Unpaid wage");
// Raise this when a role sees other rows or fields than before, so each phone gets everything again.
export const viewVersion = 1;
// What one person may see of a saved row. Null when they may not see it at all.
function visibleRow(t, saved, { role, uid, device }, compact) {
  if (neverSent.includes(t) || !allTables.includes(t)) return null;
  // A cashier pays wages, so they choose a worker but do not see rates or dues.
  if (t === "workers" && role !== "owner") return role === "cashier" ? { id: saved.id } : null;
  if (role !== "owner" && (ownerTables.includes(t) || (t === "settings" && saved.id === "backupDownload"))) return null;
  if (role === "driver") {
    if (!driverTables.includes(t)) return null;
    // The app hides the trips page until it knows the shop has reached that stage.
    if (t === "settings") return saved.id === "shop" ? pickFields(saved, ["id", "stage", "printSize"]) : null;
    const mine =
      t === "customers"
        ? saved.collector === uid || saved.collectors?.includes(uid)
        : t === "devices"
          ? saved.id === device
          : ["funds", "members"].includes(t)
            ? saved.id === uid
            : t === "trips"
              ? saved.driver === uid
              : t === "events"
                ? saved.uid === uid
                : saved.collector === uid;
    if (!mine) return null;
    if (t === "customers") return nameOnly(saved);
  }
  if (role === "cashier" && ((t === "funds" && saved.id === "drawer") || (t === "events" && saved.uid !== uid)))
    return null;
  const row = structuredClone(saved);
  if (t === "events") delete row.fingerprint;
  // A full book has a thousand used numbers, so only the skipped ones are sent.
  if (t === "books" && compact) {
    row.gaps = unusedSlips(row);
    delete row.used;
  }
  if (role !== "owner") {
    if (t === "customers") {
      row.hasPhone = !!row.phone;
      delete row.phone;
    }
    if (t === "days" && role === "cashier") hideExpected(row);
    if (t === "events" && row.p) {
      delete row.p.phone;
      if (aboutWages(row)) row.p = {};
    }
  }
  return row;
}
// What each role may see. The server sends only this, and the demo shows the same.
// Apps from before the short books ask with compact: false.
export async function viewFor(db, actor, { compact = true } = {}) {
  const data = emptyData();
  for (const t of allTables) {
    // Asking for a table that nobody of this role sees would be wasted work.
    if (neverSent.includes(t) || (actor.role === "driver" && !driverTables.includes(t))) continue;
    for (const saved of await db.all(t)) {
      const row = visibleRow(t, saved, actor, compact);
      if (row) data[t][row.id] = row;
    }
  }
  if (actor.role === "driver") {
    data.settings.shop ||= { id: "shop" };
    for (const trip of Object.values(data.trips)) await addTripLoad(db, data, trip);
  }
  return data;
}
async function addTripLoad(db, data, trip) {
  const load = trip.load && (await db.get("loads", trip.load));
  if (!load) return;
  // What the customer still owes is on the first item of the bill.
  for (const row of new Set([load, await headOf(db, load)])) {
    data.loads[row.id] = tripLoad(row);
    const c = await db.get("customers", row.customer);
    if (c) data.customers[c.id] = nameOnly(c);
  }
}
// Only what has changed since a phone last asked. "rows" are the saved rows that changed since then.
// Adding this to what the phone has gives the same as viewFor.
export async function changesFor(db, actor, rows) {
  const data = {},
    gone = [],
    put = (t, row) => ((data[t] ||= {})[row.id] = row);
  let trips;
  // Is this load, or an item of the bill it heads, on one of the driver's trips?
  const carried = async (lines) => {
    trips ||= new Set((await db.where("trips", "driver", actor.uid)).map((x) => x.load).filter(Boolean));
    return lines.some((l) => trips.has(l.id));
  };
  for (const { t, body } of rows) {
    const row = visibleRow(t, body, actor, true);
    if (row) put(t, row);
    if (actor.role !== "driver") continue;
    if (t === "trips" && row) {
      const found = { loads: {}, customers: {} };
      await addTripLoad(db, found, row);
      for (const kind of ["loads", "customers"]) for (const x of Object.values(found[kind])) put(kind, x);
    }
    if (t === "loads") {
      const bill = body.part ? [body] : (await db.where("loads", "bill", body.bill)).filter((l) => l.id === body.id || l.part === body.id);
      if (await carried(bill)) put("loads", tripLoad(body));
    }
    if (t === "customers" && !row) {
      if (await carried(await db.where("loads", "customer", body.id))) put(t, nameOnly(body));
      else if (body.former?.includes(actor.uid)) gone.push([t, body.id]);
    }
  }
  return { data, gone };
}
export function assert(ok, message) {
  if (!ok) throw new Error(message);
}
export function name(v, label = "Reference") {
  assert(
    typeof v === "string" &&
      v.trim().length > 0 &&
      v.trim().length <= 120 &&
      !/[\/\\\x00-\x1f]/.test(v) &&
      ![".", "..", "__proto__", "constructor", "prototype"].includes(
        v.trim(),
      ) &&
      !/^__.*__$/.test(v.trim()),
    label + " is invalid",
  );
  return v.trim();
}
const key = (...v) =>
  v.map((x) => encodeURIComponent(String(x)).replaceAll("~", "%7E")).join("~");
function num(v, max = 1e12) {
  assert(
    Number.isFinite(v) && v >= 0 && v <= max,
    "Enter a valid non-negative number",
  );
  return v;
}
function money(v) {
  assert(Number.isSafeInteger(v), "Amount must be in paise");
  return num(v);
}
function positive(v) {
  assert(money(v) > 0, "Amount must be positive");
  return v;
}
function qty(v) {
  assert(
    Number.isSafeInteger(v) && v > 0 && v <= 1e10,
    "Enter a positive quantity",
  );
  return v;
} // thousandths
function date(v) {
  assert(
    typeof v === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(v) &&
      !Number.isNaN(Date.parse(v)) &&
      new Date(v).toISOString().slice(0, 10) === v,
    "Invalid date",
  );
  return v;
}
function option(v, values) {
  assert(values.includes(v), "Choose a valid option");
  return v;
}
function note(v) {
  return String(v ?? "")
    .trim()
    .slice(0, 500);
}
async function need(db, t, k) {
  const x = await db.get(t, name(k));
  assert(x, "Unknown " + t + " reference: " + k);
  return x;
}
// Staff type names with different capitals and spaces.
export const sameName = (a, b) =>
  String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
// The saved record a chosen ID or a typed name stands for. Null when none, or more than one, fits.
async function known(db, t, value, fits = () => true) {
  if (!String(value ?? "").trim()) return null;
  const rows = (await db.all(t)).filter(fits);
  const exact = rows.find((x) => x.id === value);
  if (exact) return exact;
  const similar = rows.filter(
    (x) => sameName(x.id, value) || sameName(x.name ?? "", value),
  );
  return similar.length === 1 ? similar[0] : null;
}
const isDriver = (m) => m.role === "driver" && m.active;
async function supplierFor(db, p, chosen, actor) {
  if (p.newSupplier == null) return (await known(db, "suppliers", chosen))?.id;
  assert(actor.role === "owner", "Only the owner can add a supplier");
  const typed = name(p.newSupplier, "Supplier name");
  return (await known(db, "suppliers", typed))?.id || typed;
}
async function fund(db, id, delta) {
  const old = await db.get("funds", id);
  const balance = (old?.balance || 0) + delta;
  db.set("funds", id, { balance });
  return balance;
}
async function account(db, id) {
  return need(db, "customers", id);
}
export const maxImport = 500;
const plainName = (v) => String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
// What is wrong with each row of a customer list. The app shows this before saving, and the
// server asks again, because another phone may have added a customer meanwhile.
export function importProblems(rows, customers, bills) {
  const saved = new Set(customers.flatMap((c) => [plainName(c.id), plainName(c.name || c.id)])),
    names = new Set(),
    numbers = new Set(bills.map(plainName));
  return rows.map((r) => {
    const found = [],
      check = (test) => {
        try {
          test();
        } catch (e) {
          if (!found.includes(e.message)) found.push(e.message);
        }
      };
    check(() => {
      const wanted = plainName(name(r.customer, "Name"));
      assert(!saved.has(wanted), "This customer is already saved");
      assert(!names.has(wanted), "This name is in the file twice");
      names.add(wanted);
    });
    check(() => phoneNumber(r.phone));
    check(() => r.limit == null || money(r.limit));
    check(() => option(r.lang, languages));
    check(() => money(r.due));
    if (r.due > 0) {
      check(() => date(r.dueDate));
      check(() => {
        const wanted = plainName(name(r.bill, "Bill number"));
        assert(!numbers.has(wanted), "This bill number is already used");
        numbers.add(wanted);
      });
    }
    return found;
  });
}
// A short check value for a long entry, so the entry itself is not kept twice.
function digest(text) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return [text.length, a >>> 0, b >>> 0].join("-");
}
async function reference(db, kind, ref, id) {
  const k = key(kind, name(ref));
  const old = await db.get("refs", k);
  if (old && !old.released) return false;
  db.set("refs", k, { event: id });
  return true;
}
const sum = (rows, field) => rows.reduce((n, r) => n + (r[field] || 0), 0);
// A correction counts on the day it is made, so the totals of a closed day never change.
// A balance from the old books. It is owed, but it is not a sale of the day it was entered.
export const isOldBalance = (l) => l.opening === true || l.material === "Opening balance";
export function salesOn(data, day) {
  const loads = Object.values(data.loads).filter((l) => !isOldBalance(l));
  return (
    sum(loads.filter((l) => l.day === day), "total") -
    sum(loads.filter((l) => l.cancelledOn === day), "total")
  );
}
export function collectedOn(data, day) {
  const receipts = Object.values(data.receipts).filter((r) => r.verified);
  return (
    sum(receipts.filter((r) => r.day === day), "amount") -
    sum(receipts.filter((r) => r.reversedOn === day), "amount")
  );
}
// Cash differences that day closes have recorded since this receipt, and no other
// reversed receipt has used. The drawer was already corrected by these amounts.
// A late close can belong to an older day than the receipt, so the time of the count matters.
function openDifferences(days, receipts, receipt, side) {
  const sign = side === "short" ? -1 : 1,
    used = (day) => receipts.reduce((n, r) => n + (r.closedOn?.[side]?.[day] || 0), 0);
  return days
    .filter((d) => d.status === "final" && (d.id >= receipt.day || d.countedAt >= receipt.seq))
    .sort((x, y) => (x.closedAt || 0) - (y.closedAt || 0) || x.id.localeCompare(y.id))
    .map((d) => [d.id, Math.max(0, sign * (d.variance || 0)) - used(d.id)])
    .filter(([, amount]) => amount > 0);
}
export function closedDifference(days, receipts, receipt) {
  const total = (side) =>
    openDifferences(days, receipts, receipt, side).reduce((n, [, amount]) => n + amount, 0);
  return { short: total("short"), extra: total("extra") };
}
// Days before today that nobody has closed, oldest first.
export const openDays = (days, today) =>
  days
    .filter((d) => d.status !== "final" && d.id < today)
    .map((d) => d.id)
    .sort();
// A phone that has finished a later day has finished the earlier ones too.
export const signedOff = (device, day) => (device?.submitted || "") >= day;

// What a customer may still take on credit. Used by the bill form, the sale and the dispatch.
export function creditFor(customer, loads, reservations, day) {
  const unpaid = loads.filter((l) => l.due > 0);
  return {
    free: (customer?.limit || 0) - sum(unpaid, "due") - sum(reservations, "remaining"),
    overdue: unpaid.some((l) => l.dueDate < day),
    // While a bill the owner approved is unpaid, the owner decides about any new credit.
    approved: unpaid.some((l) => l.approval || l.release),
  };
}
export const creditAllowed = (credit, amount) =>
  credit.free >= amount && !credit.overdue && !credit.approved;
// Goods wait for bank money until it is verified, unless the owner turns this off.
export const holdsDelivery = (settings) => settings?.holdDelivery !== false;
// Bank money on a bill counts as unpaid until it is verified. "clear": deliver. "hold": wait until
// it is verified. "warn": deliver, the owner does not hold goods for it. "unpaid": the money never
// came, so wait until the bill is paid another way or allowed on credit.
export function deliveryState(item, { loads, receipts }, settings) {
  // The money of a bill holds all its items. JCB work is not delivered.
  const load = loads.find((l) => l.id === item.part) || item;
  if (!load.awaiting || load.cancelled || load.release || load.working) return "clear";
  if (load.due <= (load.granted || 0)) return "clear";
  if (receipts.some((r) => r.target === load.id && !r.verified && !r.reversed))
    return holdsDelivery(settings) ? "hold" : "warn";
  const first = receipts.find((r) => r.id === load.awaiting);
  return first?.verified && !first.reversed ? "clear" : "unpaid";
}
// Why goods may not leave now. Empty when they may.
export const deliveryStop = (state) =>
  state === "hold"
    ? "Payment not verified. Do not deliver yet"
    : state === "unpaid"
      ? "Payment not received. Do not deliver yet"
      : "";
async function deliveryOf(db, item, settings) {
  const load = await headOf(db, item),
    receipts = await db.where("receipts", "customer", load.customer);
  return deliveryState(load, { loads: [load], receipts }, settings);
}
// The number of a UPI or Bank payment, written the same way every time so it can be compared.
export const bankNumber = (v) => note(v).replace(/\s+/g, "").toUpperCase();
// Cash that came into the drawer on the days after this one.
const laterCash = async (db, day) =>
  sum((await db.all("days")).filter((d) => d.id > day), "cash");
const sentOut = (load) => (load.dispatched || 0) - (load.returned || 0);
async function reserveTotal(db, t, field, v) {
  return (await db.where(t, field, v)).reduce((n, r) => n + r.remaining, 0);
}
async function allocate(db, customer) {
  const receipts = (await db.where("receipts", "customer", customer))
    .filter((r) => r.available > 0 && r.verified && !r.held)
    .sort((a, b) => a.seq - b.seq || a.id.localeCompare(b.id));
  const loads = (await db.where("loads", "customer", customer))
    .filter((l) => l.due > 0)
    .sort(
      (a, b) =>
        a.dueDate.localeCompare(b.dueDate) ||
        a.bill.localeCompare(b.bill, "en", { numeric: true }) ||
        a.id.localeCompare(b.id, "en", { numeric: true }),
    );
  for (const r of receipts) {
    for (const l of loads) {
      if (!r.available) break;
      if (!l.due || (r.target && r.target !== l.id)) continue;
      const amount = Math.min(l.due, r.available);
      l.due -= amount;
      r.available -= amount;
      r.allocations[l.id] = (r.allocations[l.id] || 0) + amount;
      db.set("loads", l.id, l);
    }
    db.set("receipts", r.id, r);
  }
  // Nothing is owed now, so the promise is kept. It must not hold back reminders for a later bill.
  const c = await db.get("customers", customer);
  if (c?.promise && loads.every((l) => !l.due)) db.set("customers", c.id, { ...c, promise: "" });
}
const customerAvailable = async (db, c, day) =>
  creditFor(
    c,
    await db.where("loads", "customer", c.id),
    await db.where("reservations", "customer", c.id),
    day,
  );
const phoneNumber = (v) => {
  const phone = String(v || "").replace(/[\s-]/g, "");
  assert(!phone || /^\+?[0-9]{10,15}$/.test(phone), "Invalid receipt phone");
  return phone;
};
// Verified money the customer has paid ahead. Money kept for another bill is not included.
export const advanceFor = (receipts, load) =>
  sum(
    receipts.filter((r) => r.verified && !r.held && (!r.target || r.target === load)),
    "available",
  );
// Bank money taken for a waiting bill that is not verified yet.
const pendingFor = (w, receipts) =>
  receipts.find((r) => r.target === w.details.load && !r.verified && !r.reversed);
// What stays unpaid if the owner approves this waiting bill now.
export const waitingAmount = (w, receipts) => {
  const mine = receipts.filter((r) => r.customer === w.customer);
  return Math.max(
    0,
    w.total - advanceFor(mine, w.details.load) - (pendingFor(w, mine)?.amount || 0),
  );
};
// Turns the details of a bill into a posted sale, with its bill number.
// The money of the whole bill is on its first item. The other items point to it, so they can
// be dispatched one by one, but a part payment can never make one of them look paid.
async function postBill(db, bill, details, day, at) {
  const { load, items = [], job, ...rest } = details,
    first = load || bill,
    { customer, site, dueDate, invoiceDoc, slip } = rest;
  db.set("refs", key("bill", bill), { customer, day, ...(job && { exclusive: true }) });
  db.set("loads", first, { ...rest, bill, due: rest.total, day, at });
  for (const [line, { load: id, ...item }] of items.entries())
    if (line)
      db.set("loads", id, {
        ...item, customer, site, dueDate, invoiceDoc, ...(slip && { slip }),
        bill, day, at, part: first, line, total: 0, due: 0,
      });
  if (job) db.set("jobs", job.id, { ...job, bill });
}
// The item that carries the money, for any item of the bill.
const headOf = async (db, load) => (load?.part ? await need(db, "loads", load.part) : load);
const billTaken = (claim, customer, day) =>
  claim &&
  (claim.customer !== customer || claim.exclusive || (claim.day && claim.day !== day));
async function billNumber(db, supplied) {
  if (supplied) return name(supplied);
  const counter = await db.get("settings", "billSequence");
  let next = counter?.last || 0;
  let bill;
  do {
    next++;
    bill = "VB-" + String(next).padStart(6, "0");
  } while (
    (await db.get("refs", key("bill", bill))) ||
    (await db.where("loads", "bill", bill)).length
  );
  db.set("settings", "billSequence", { last: next });
  return bill;
}

export async function post(db, e, actor, now = Date.now()) {
  const { id, type, day, p = {} } = e;
  name(id);
  date(day);
  name(actor.uid);
  name(actor.device);
  assert(
    Object.hasOwn(roles, type) && roles[type].includes(actor.role),
    "This action requires another role",
  );
  assert(
    e.uid === actor.uid && e.device === actor.device && e.shop === actor.shop,
    "Wrong shop, user or device",
  );
  // A customer list can be long. Its rows are kept once, apart from the audit log.
  const list = type === "importCustomers",
    asked = JSON.stringify([day, type, p]),
    fingerprint = list ? digest(asked) : asked;
  const old = await db.get("events", id);
  if (old) {
    assert(
      old.uid === actor.uid &&
        old.device === actor.device &&
        old.fingerprint === fingerprint,
      "Event identity already used",
    );
    return { status: old.status, id };
  }
  const today = businessDay(new Date(now));
  assert(day <= today, "Future business day");
  const d = (await db.get("days", day)) || {
    id: day,
    status: "open",
    revision: 0,
  };
  let attachment = null;
  if (e.attachment) {
    const file = e.attachment;
    assert(
      ["application/pdf", "image/jpeg", "image/png"].includes(file.mime) &&
        typeof file.base64 === "string" &&
        file.base64.length <= 360000 &&
        /^[A-Za-z0-9+/]+=*$/.test(file.base64),
      "Use a PDF, JPEG or PNG up to 256 KB",
    );
    attachment = {
      filename: name(file.filename),
      mime: file.mime,
      base64: file.base64,
      uid: actor.uid,
      day,
    };
    db.set("evidence", id, attachment);
  }
  const audit = {
    id,
    type,
    day,
    attachment: attachment?.filename || "",
    uid: actor.uid,
    device: actor.device,
    at: now,
    p,
    fingerprint,
  };
  function record(status, reason = "") {
    db.set("events", id, { ...audit, status, reason });
    return { status, id, reason };
  }
  function review(reason) {
    db.set("reviews", id, {
      day,
      type,
      uid: actor.uid,
      device: actor.device,
      reason,
      p,
      status: "open",
    });
    return record("review", reason);
  }
  // An entry from an older app, or one made with no signal, has already happened in the
  // shop. The owner reviews it, so it is never refused. Nothing may be changed before this.
  function refuse(message) {
    assert(!(e.format >= 2) || e.offline, message);
    return review(message);
  }
  // A print is only noted, so the next one can say "Duplicate". It moves no money, so it does
  // not start a day, undo a drawer count or reopen a phone that has finished.
  if (type === "printed") {
    const count = (table, row) => db.set(table, row.id, { ...row, printed: (row.printed || 0) + 1 });
    if (option(p.kind, ["bill", "receipt"]) === "receipt") {
      const r = await db.get("receipts", name(p.ref));
      assert(actor.role !== "driver" || r?.collector === actor.uid, "This action requires another role");
      if (r) count("receipts", r);
      return record("posted");
    }
    assert(actor.role !== "driver", "This action requires another role");
    const l = await db.get("loads", name(p.ref));
    assert(l, "This is not a bill yet. Wait for the owner’s approval");
    for (const line of await db.where("loads", "bill", l.bill))
      if (line.customer === l.customer) count("loads", line);
    return record("posted");
  }
  // The owner opened a ready message in WhatsApp. Nobody can see here if it was really sent, so
  // keep the opening date and time. Older phones did not record the language.
  if (type === "reminder") {
    const kind = option(p.kind, ["bill", "paid", "due", "cancelled"]),
      c = await db.get("customers", name(p.customer));
    if (p.lang !== undefined) {
      option(p.lang, languages);
      audit.openedAt = Number.isSafeInteger(e.created) && e.created > 0 && e.created <= now &&
        businessDay(new Date(e.created)) === day ? e.created : now;
    }
    if (!c) return review("Choose a saved customer");
    const later = (saved) => (saved > day ? saved : day),
      field = kind === "cancelled" ? "cancelTold" : "messaged";
    if (kind === "due") db.set("customers", c.id, { ...c, reminded: later(c.reminded) });
    for (const id of Array.isArray(p.bills) ? p.bills : []) {
      const l = await db.get("loads", name(id));
      if (l?.customer !== c.id) continue;
      const next = { ...l, [field]: later(l[field]) };
      if (kind === "cancelled" && p.lang)
        next.cancelLanguages = [...new Set([...(l.cancelLanguages || []), p.lang])];
      db.set("loads", l.id, next);
    }
    return record("posted");
  }
  // The time shown on bills and receipts. An entry made with no signal arrives later, so it
  // keeps the phone's time, unless that clock is clearly wrong.
  const madeAt =
    e.offline &&
    Number.isInteger(e.created) &&
    e.created <= now &&
    businessDay(new Date(e.created)) === day
      ? e.created
      : now;
  // A new day can start before the last one is closed. Entries for a day that is still
  // open go to that day, so the shop's current day only moves forward.
  const activeDay = await db.get("settings", "activeDay");
  assert(!list || d.status !== "final", "Today is already closed. Import the list tomorrow");
  if (d.status === "final" || (day < activeDay?.day && !(await db.get("days", day))))
    return review("Late entry for a closed or prior day");
  if (!activeDay || activeDay.day < day) db.set("settings", "activeDay", { day });
  const drawer = async () => (await db.get("funds", "drawer"))?.balance || 0,
    drawerBefore = await drawer();
  const policy = (await db.get("settings", "shop")) || {};
  const stages = ["1a", "1b", "1c", "2"];
  const stage = [
    "trip",
    "deliver",
    "adjust",
    "returnStock",
    "reserveStock",
    "releaseStock",
    "discrepancy",
  ].includes(type)
    ? "1b"
    : ["wage", "jcb"].includes(type)
      ? "1c"
      : ["hire", "vehicleCost"].includes(type)
        ? "2"
        : "1a";
  assert(
    stages.indexOf(policy.stage || "1a") >= stages.indexOf(stage),
    "Enable this release in shop settings first",
  );
  if (!["close", "count", "submitDevice", "correct"].includes(type)) {
    d.revision++;
    d.status = "open";
    db.set("days", day, d);
  }
  const dev = await db.get("devices", actor.device);
  if (dev && type !== "submitDevice" && type !== "close") {
    db.set("devices", actor.device, {
      ...dev,
      lastDay: day,
      submitted: dev.submitted < day ? dev.submitted : "",
    });
  }
  let status = "posted";
  switch (type) {
    case "policy":
      db.set("settings", "shop", {
        ...policy,
        stage: option(p.stage || policy.stage || "1a", stages),
        requireInvoice: !!p.requireInvoice,
        requireTransport: !!p.requireTransport,
        scope: option(p.scope, ["Pilot", "Whole shop"]),
        // Older apps do not send these, so keep what the owner saved.
        newLimit: money(p.newLimit ?? policy.newLimit ?? 0),
        payDays: payDays(p.payDays ?? policy.payDays ?? 7),
        askOwner: !!(p.askOwner ?? policy.askOwner),
        holdDelivery: !!(p.holdDelivery ?? policy.holdDelivery ?? true),
        printSize: option(p.printSize ?? policy.printSize ?? printSizes[0], printSizes),
      });
      break;
    case "customer": {
      const entered = name(p.customer);
      const customer =
        (await db.where("customers", "name", entered))[0]?.id || entered;
      const previous = await db.get("customers", customer);
      const phone = phoneNumber(p.phone);
      assert(!p.sms || phone || previous?.phone, "A verified number is required");
      db.set("customers", customer, {
        ...previous,
        name: previous?.name || customer,
        limit: money(p.limit),
        // The number is needed for credit, so an empty box does not remove it.
        phone: phone || previous?.phone || "",
        sms: !!p.sms,
        lang: p.lang ? option(p.lang, languages) : previous?.lang || languages[0],
        // The form does not ask for a collector, so an edit keeps the one who has the account.
        collector: p.collector ? name(p.collector) : previous?.collector || "",
        // The phone of the earlier collector has to forget this customer.
        ...(p.collector && previous?.collector && {
          former: [...new Set([...(previous.former || []), previous.collector])],
        }),
      });
      break;
    }
    case "importCustomers": {
      const rows = Array.isArray(p.rows) ? p.rows : [];
      assert(!e.offline, "This action requires a connection");
      assert(rows.length, "The file has no customers");
      assert(rows.length <= maxImport, "Use a file with up to 500 customers");
      const bills = (await db.all("loads")).map((l) => l.bill),
        problems = importProblems(rows, await db.all("customers"), bills),
        wrong = problems.findIndex((x) => x.length);
      // One wrong row stops the whole list, so nobody has to find out what was saved.
      assert(wrong < 0, `Row ${wrong + 1}: ${problems[wrong]?.[0]}`);
      for (const [i, r] of rows.entries()) {
        const customer = name(r.customer);
        db.set("customers", customer, {
          name: customer,
          limit: r.limit ?? policy.newLimit ?? 0,
          phone: phoneNumber(r.phone),
          sms: false,
          lang: r.lang,
          collector: "",
        });
        if (!r.due) continue;
        const bill = name(r.bill);
        db.set("refs", key("bill", bill), { customer, day, exclusive: true });
        db.set("loads", id + "-" + (i + 1), {
          opening: true, customer, bill, site: "Opening", material: "Opening balance", day, at: now,
          dueDate: r.dueDate, total: r.due, due: r.due,
        });
      }
      db.set("evidence", id, { uid: actor.uid, day, rows });
      audit.p = { customers: rows.length, due: sum(rows, "due") };
      break;
    }
    case "renameCustomer": {
      const customer = await account(db, p.customer);
      const displayName = name(p.displayName, "Customer name");
      const matches = await db.where("customers", "name", displayName);
      assert(
        !matches.some((c) => c.id !== customer.id),
        "Another customer already uses that name",
      );
      db.set("customers", customer.id, { ...customer, name: displayName });
      break;
    }
    case "promise": {
      const c = await account(db, p.customer);
      db.set("customers", c.id, {
        ...c,
        promise: date(p.date),
        note: note(p.note),
      });
      break;
    }
    case "assignCollector": {
      const c = await account(db, p.customer);
      await need(db, "members", p.collector);
      db.set("customers", c.id, {
        ...c,
        collectors: [...new Set([...(c.collectors || []), name(p.collector)])],
      });
      break;
    }
    case "opening": {
      const ref = name(p.ref);
      assert(
        name(p.ownerSign) && name(p.accountant),
        "Opening approvals required",
      );
      const kind = option(p.kind, [
        "Drawer",
        "Driver cash",
        "Customer due",
        "Supplier due",
        "Unpaid wage",
        "Godown stock",
      ]);
      const subject =
        kind === "Drawer"
          ? "drawer"
          : kind === "Driver cash"
            ? (await known(db, "members", p.subject, isDriver))?.id
            : kind === "Supplier due"
              ? await supplierFor(
                  db,
                  { newSupplier: p.newSupplier ?? p.subject },
                  "",
                  actor,
                )
              : name(p.subject);
      if (!subject) return refuse("Choose a driver from the staff list");
      if (!(await reference(db, "opening", ref, id))) {
        const claim = await db.get("refs", key("opening", ref));
        const original = await db.get("events", claim.event);
        if (
          original &&
          Object.keys(p).length === Object.keys(original.p).length &&
          Object.keys(p).every((k) => p[k] === original.p[k])
        )
          return record("posted", "Opening already imported");
        return review("Opening reference conflicts with an earlier import");
      }
      const amount =
        kind === "Godown stock" ? qty(p.quantity) : money(p.amount);
      if (["Drawer", "Driver cash"].includes(kind))
        await fund(db, subject, amount);
      if (kind === "Customer due") {
        await account(db, subject);
        db.set("loads", id, {
          opening: true,
          customer: subject,
          bill: ref,
          site: "Opening",
          material: "Opening balance",
          day,
          dueDate: date(p.dueDate),
          total: amount,
          due: amount,
        });
        await allocate(db, subject);
      }
      if (kind === "Supplier due") {
        const s = await db.get("suppliers", subject);
        db.set("suppliers", subject, { ...s, due: (s?.due || 0) + amount });
      }
      if (kind === "Unpaid wage") {
        const w = await need(db, "workers", subject);
        db.set("workers", subject, { ...w, due: w.due + amount });
      }
      if (kind === "Godown stock") {
        const s = await need(db, "stock", subject);
        db.set("stock", subject, { ...s, quantity: s.quantity + amount });
      }
      break;
    }
    case "book": {
      const book = name(p.book),
        collector = name(p.collector);
      await need(db, "members", collector);
      assert(!(await db.get("books", book)), "Book already assigned");
      assert(
        Number.isSafeInteger(p.start) &&
          Number.isSafeInteger(p.end) &&
          p.start > 0 &&
          p.end >= p.start &&
          p.end - p.start < 1000,
        "Invalid slip range (maximum 1000)",
      );
      const devices = (await db.where("devices", "uid", collector)).filter(
        (d) => d.active,
      );
      const assigned = p.forDevice
        ? devices.find((d) => d.id === p.forDevice)
        : devices[0];
      assert(
        !p.forDevice || assigned,
        "Choose a device belonging to the collector",
      );
      db.set("books", book, {
        collector,
        issuingDevice: assigned?.id || "",
        start: p.start,
        end: p.end,
        last: p.start - 1,
        day,
        used: {},
      });
      break;
    }
    case "markBook":
    case "voidSlip": {
      const b = await need(db, "books", p.book);
      assert(
        actor.role === "owner" || b.collector === actor.uid,
        "Book belongs to another collector",
      );
      assert(
        Number.isInteger(p.serial) &&
          p.serial >= b.start - 1 &&
          p.serial <= b.end,
        "Outside book range",
      );
      if (type === "voidSlip") {
        assert(
          p.serial >= b.start && !b.used[p.serial] && note(p.reason),
          "A reason and unused slip are required",
        );
        b.used[p.serial] = "void";
      }
      b.last = Math.max(b.last, p.serial);
      db.set("books", b.id, { ...b, day });
      break;
    }
    case "reserveCredit": {
      const c = await account(db, p.customer),
        amount = positive(p.amount);
      const a = await customerAvailable(db, c, day);
      await need(db, "devices", p.forDevice);
      assert(amount <= a.free, "Above available customer credit");
      assert(
        !(a.overdue || a.approved) || note(p.reason),
        "Owner must explain overdue credit",
      );
      db.set("reservations", id, {
        customer: c.id,
        device: p.forDevice,
        day,
        remaining: amount,
      });
      break;
    }
    case "releaseCredit":
    case "releaseStock": {
      const t = type === "releaseCredit" ? "reservations" : "stockHolds";
      const r = await need(db, t, p.ref);
      const device = await need(db, "devices", r.device);
      assert(
        signedOff(device, r.day) || (!device.active && note(p.reason)),
        "Reconcile the device before releasing the reservation",
      );
      db.set(t, r.id, { ...r, remaining: 0, released: true });
      break;
    }
    case "sale":
    case "jcb": {
      // Everything is checked first and saved after, so a refused bill changes nothing.
      // The JCB form of older apps does not ask for a payment.
      const jcb = type === "jcb",
        asksPayment = e.format >= (jcb ? 4 : 3);
      assert(!jcb || !e.offline, "This action requires a connection");
      const customerId = name(p.customer);
      const saved =
        (await db.get("customers", customerId)) ||
        (p.newCustomer === true && (await db.where("customers", "name", customerId))[0]);
      assert(saved || p.newCustomer === true, "Customer not found");
      const c = saved || {
        id: customerId,
        name: customerId,
        limit: policy.newLimit || 0,
        phone: "",
        sms: false,
        collector: "",
      };
      const typed = p.bill ? name(p.bill) : "",
        claim = typed && (await db.get("refs", key("bill", typed)));
      if (claim?.cancelled)
        return refuse("This bill was cancelled. Use a new bill number");
      assert(
        !jcb || !typed || (!claim && !(await db.where("loads", "bill", typed)).length),
        "Bill reference already used",
      );
      assert(
        !billTaken(claim, c.id, day),
        "Bill already belongs to another customer",
      );
      assert(
        !policy.requireInvoice || note(p.invoiceDoc),
        "Invoice registration document required",
      );
      const lines = [];
      let work;
      if (jcb) {
        assert((await need(db, "vehicles", p.vehicle)).kind === "JCB", "Select a JCB");
        work = jcbWork(p);
        assert(work.working > 0, "Working time must exceed breaks");
        lines.push({
          // Older apps send no load reference. The bill number is used instead.
          load: p.load ? name(p.load) : "",
          material: "JCB",
          unit: "hour",
          quantity: Math.round((work.working * 1000) / 60),
          rate: p.rate,
        });
      } else {
        const items = billItems(p);
        assert(
          Array.isArray(items) && items.length > 0 && items.length <= maxItems,
          "Add 1 to 20 items",
        );
        for (const x of items) {
          const material = await need(db, "stock", x.material);
          assert(material.unit === x.unit, "Use the registered stock unit");
          const line = {
            load: name(x.load),
            material: material.id,
            unit: x.unit,
            quantity: qty(x.quantity),
            rate: money(x.rate),
          };
          if (actor.role === "cashier")
            assert(
              material.rate != null && material.rate === line.rate,
              "Use the owner-approved material rate",
            );
          lines.push(line);
        }
      }
      const loads = lines.map((x) => x.load).filter(Boolean);
      for (const [i, load] of loads.entries())
        assert(
          loads.indexOf(load) === i &&
            !(await db.get("loads", load)) &&
            !(await db.get("refs", key("load", load))),
          "Load reference already billed",
        );
      // The first item carries the money of the whole bill.
      const load = lines[0].load;
      const delivery = jcb ? 0 : money(p.delivery || 0),
        tax = jcb ? 0 : money(p.tax || 0),
        total = positive(jcb ? work.total : saleTotal(p));
      const paid = money(p.paid || 0),
        digital = money(p.digital || 0);
      assert(paid + digital <= total, "Payment exceeds bill");
      if (digital) option(p.digitalMode, ["UPI", "Bank"]);
      // Only an entry with a reservation relies on what the phone knew. The rest is decided now.
      const advance =
        e.offline && (p.reserve || !p.payLater)
          ? 0
          : advanceFor(await db.where("receipts", "customer", c.id), load);
      const credit = Math.max(0, total - paid - digital - advance),
        phone = phoneNumber(p.phone),
        dueDate = date(p.dueDate);
      // Unless the owner wants to be asked, credit is given at once. The limit is only a warning.
      const asks = !!policy.askOwner;
      let approval, reservation;
      if (credit && asksPayment && !c.phone && !phone)
        return refuse("A phone number is needed to buy on credit");
      if (credit && p.reserve) {
        const r = await db.get("reservations", name(p.reserve)),
          covers =
            r?.device === actor.device && r.customer === c.id && r.day === day && r.remaining >= credit;
        assert(covers || !asks, "Insufficient device credit allowance");
        if (covers) reservation = r;
      } else if (credit) {
        assert(!asks || !e.offline || p.payLater, "Offline credit requires a reservation");
        assert(!asksPayment || p.payLater, "Enter the payment or choose Pay later");
        if (asks && !creditAllowed(await customerAvailable(db, c, day), credit)) {
          assert(p.payLater, "Credit requires owner approval");
          if (actor.role === "owner" && p.approve === true)
            approval = { by: actor.uid, at: now, amount: credit, dueDate, event: id };
          else status = "waiting";
        }
      }
      const details = {
        ...lines[0],
        customer: c.id,
        by: actor.uid,
        site: name(p.site),
        ...(jcb
          ? { working: work.working, travelFee: work.travelFee, job: jobOf(p, id, day, work) }
          : { delivery, tax }),
        total,
        dueDate,
        invoiceDoc: note(p.invoiceDoc),
        ...(lines.length > 1 && {
          amount: itemAmount(lines[0]),
          items: lines.map((x) => ({ ...x, amount: itemAmount(x) })),
        }),
        // The customer may have a slip that was printed before the bill had a number.
        ...((e.offline || Math.abs(now - e.created) > 5000) && { slip: slipCode(id) }),
      };
      const bankReceipt = id + "-bank";
      if (!saved || (phone && !c.phone))
        db.set("customers", c.id, { ...c, phone: c.phone || phone });
      if (status === "waiting") {
        for (const x of loads) db.set("refs", key("load", x), { event: id });
        db.set("approvals", id, {
          status,
          customer: c.id,
          details: { ...details, bill: typed },
          total,
          paid,
          digital,
          unpaid: credit,
          dueDate,
          day,
          uid: actor.uid,
          device: actor.device,
          at: now,
        });
      } else {
        if (reservation)
          db.set("reservations", reservation.id, {
            ...reservation,
            remaining: reservation.remaining - credit,
          });
        await postBill(
          db,
          typed || (await billNumber(db)),
          {
            ...details,
            granted: credit,
            ...(approval && { approval }),
            ...(reservation && { reserve: reservation.id, credit }),
            ...(digital && { awaiting: bankReceipt }),
          },
          day,
          madeAt,
        );
      }
      // Money taken is recorded now, even while the bill waits, so the drawer stays right.
      const taken = { customer: c.id, book: p.book, automatic: p.automatic, target: load };
      if (paid)
        await receive(
          db,
          { ...taken, serial: p.serial, amount: paid, mode: "Cash" },
          actor,
          id,
          day,
          now,
          false,
          madeAt,
        );
      if (digital)
        await receive(
          db,
          {
            ...taken,
            serial: p.digitalSerial,
            amount: digital,
            mode: p.digitalMode,
            bankRef: p.bankRef,
          },
          actor,
          bankReceipt,
          day,
          now,
          false,
          madeAt,
        );
      await allocate(db, c.id);
      break;
    }
    case "receipt": {
      const result = await receive(db, p, actor, id, day, now, true, madeAt);
      if (result) return review(result);
      await allocate(db, p.customer);
      break;
    }
    case "verify": {
      const r = await need(db, "receipts", p.ref);
      assert(!r.reversed, "This receipt was reversed");
      assert(!r.verified, "This payment is already verified");
      // Older apps ask the owner to type the number that the bank shows.
      const bankRef = r.bankRef || bankNumber(p.bankRef);
      // The same number can be one payment shown twice, so it needs a second yes.
      assert(
        p.again === true || !(await sameNumber(db, bankRef, r.id)).some((x) => x.verified),
        "This number was used before for a verified payment. Check the bank again",
      );
      db.set("receipts", r.id, { ...r, bankRef, verified: true, verifiedBy: actor.uid, verifiedAt: now });
      await allocate(db, r.customer);
      break;
    }
    case "handover": {
      const from = name(p.from);
      assert(
        from !== "drawer" && from !== actor.uid,
        "A second person must receive the cash",
      );
      const amount = positive(p.amount),
        held = await db.get("funds", from);
      assert(held?.balance >= amount, "Handover exceeds cash held");
      await fund(db, from, -amount);
      await fund(db, "drawer", amount);
      break;
    }
    case "payout":
    case "vehicleCost": {
      const amount = positive(p.amount),
        kind =
          type === "vehicleCost"
            ? "Vehicle"
            : option(p.kind, ["Wages", "Supplier", "Fuel", "Expense"]);
      const who =
        kind === "Wages"
          ? (await known(db, "workers", p.subject))?.id
          : kind === "Supplier"
            ? await supplierFor(db, p, p.subject, actor)
            : name(p.subject);
      if (!who)
        return refuse(
          kind === "Wages"
            ? "Choose a worker from the list"
            : "Choose a supplier from the list",
        );
      if (kind === "Wages") {
        const w = await db.get("workers", who);
        db.set("workers", who, { ...w, due: w.due - amount });
      }
      if (kind === "Supplier") {
        const s = await db.get("suppliers", who);
        db.set("suppliers", who, { ...s, due: (s?.due || 0) - amount });
      }
      if (kind === "Vehicle") {
        await need(db, "vehicles", who);
        db.set("costs", id, {
          vehicle: who,
          amount,
          kind: option(p.costType, [
            "Fuel",
            "Maintenance",
            "Outside transport",
          ]),
          day,
        });
      }
      await fund(db, "drawer", -amount);
      db.set("payouts", id, {
        kind,
        subject: who,
        amount,
        day,
        note: note(p.note),
      });
      break;
    }
    case "submitDevice":
      db.set("devices", actor.device, { ...dev, lastDay: day, submitted: day });
      break;
    case "count": {
      // The whole drawer is counted. Cash from the days after this one is taken out.
      d.physical = money(p.amount);
      d.counted = d.physical - (await laterCash(db, day));
      d.countedBy = actor.uid;
      d.countedAt = now;
      d.status = "provisional";
      d.countRevision = d.revision;
      db.set("days", day, d);
      break;
    }
    case "close": {
      assert(
        day === today || d.status === "provisional",
        "Count the drawer first",
      );
      assert(
        d.status === "provisional" && d.countRevision === d.revision,
        "A fresh physical count is required",
      );
      assert(
        !openDays(await db.all("days"), day).length,
        "Close the earlier day first",
      );
      const devices = (await db.all("devices")).filter(
        (x) => x.active && x.expected !== false && !signedOff(x, day),
      );
      const gaps = [];
      for (const b of await db.all("books")) gaps.push(...unusedSlips(b).map((n) => b.id + "-" + n));
      const expected = (await drawer()) - (await laterCash(db, day));
      assert(
        !(devices.length || gaps.length) ||
          (actor.role === "owner" && note(p.reason)),
        "Owner exception needed for missing device or slips",
      );
      assert(
        expected === d.counted || note(p.reason),
        "Explain the cash difference",
      );
      const snapshot = {
        ...d,
        status: "final",
        expected,
        custody: (await db.all("funds")).filter(x => x.id !== "drawer" && x.balance !== 0),
        pendingBank: (await db.all("receipts")).filter(x => !x.verified && !x.reversed).map(x => x.id),
        variance: d.counted - expected,
        missingDevices: devices.map((x) => x.id),
        gaps,
        reason: note(p.reason),
        closedBy: actor.uid,
        closedAt: now,
      };
      if (devices.length || gaps.length || snapshot.variance)
        db.set("reviews", id, {
          type: "close",
          day,
          status: "open",
          reason: note(p.reason),
          p: {
            gaps,
            devices: snapshot.missingDevices,
            variance: snapshot.variance,
          },
        });
      db.set("days", day, snapshot);
      await fund(db, "drawer", snapshot.variance);
      break;
    }
    case "correct": {
      const r = await need(db, "reviews", p.ref);
      assert(
        r.status === "open" && note(p.reason),
        "Open review and explanation required",
      );
      if (
        r.reason === "Late entry for a closed or prior day" &&
        r.type !== "receipt"
      ) {
        const replacement = await need(db, "events", p.replacement);
        assert(
          day > r.day &&
            replacement.type === r.type &&
            replacement.status === "posted" &&
            replacement.day === day,
          "Link the replacement entry posted in this open day",
        );
        assert(
          await reference(db, "correction", replacement.id, id),
          "Replacement already linked",
        );
      } else if (r.reason === "Late entry for a closed or prior day") {
        assert(day > r.day, "Use a later open day");
        assert(
          r.type === "receipt",
          "Use a separately referenced compensating entry for this transaction",
        );
        const originalActor = {
          ...actor,
          uid: r.uid,
          role: (await need(db, "members", r.uid)).role,
          device: r.device,
        };
        const result = await receive(
          db,
          r.p,
          originalActor,
          r.id,
          day,
          now,
          true,
        );
        assert(!result, result);
        const lateReceipt = await db.get("receipts", r.id);
        db.set("receipts", r.id, {
          ...lateReceipt,
          occurredOn: r.day,
          correction: id,
        });
        if (p.alreadyCounted) {
          assert(
            originalActor.role !== "driver" && r.p.mode === "Cash",
            "Only cash already counted in the drawer qualifies",
          );
          await fund(db, "drawer", -r.p.amount);
        }
        await allocate(db, r.p.customer);
      }
      db.set("reviews", r.id, {
        ...r,
        status: "resolved",
        resolvedBy: actor.uid,
        resolution: note(p.reason),
        correction: id,
      });
      d.status = "open";
      d.revision++;
      db.set("days", day, d);
      break;
    }
    case "material": {
      const m = name(p.material),
        s = await db.get("stock", m);
      assert(!s || s.unit === p.unit, "Stock unit cannot change after setup");
      db.set("stock", m, {
        ...s,
        unit: name(p.unit),
        quantity: s?.quantity || 0,
        rate: p.rate == null ? (s?.rate ?? null) : money(p.rate),
      });
      break;
    }
    case "reserveStock": {
      const s = await need(db, "stock", p.material),
        q = qty(p.quantity);
      await need(db, "devices", p.forDevice);
      assert(
        !s.blocked &&
          q <=
            s.quantity -
              (await reserveTotal(db, "stockHolds", "material", s.id)),
        "Insufficient stock",
      );
      db.set("stockHolds", id, {
        material: s.id,
        device: p.forDevice,
        remaining: q,
        day,
      });
      break;
    }
    case "trip": {
      const route = option(p.route, [
        "Godown → customer",
        "Quarry → godown",
        "Quarry → customer",
      ]);
      const m = await need(db, "stock", p.material),
        q = qty(p.quantity),
        slip = name(p.ref);
      const outsideDriver =
        p.outsideDriver == null ? "" : name(p.outsideDriver, "Driver name");
      const driver = outsideDriver
        ? ""
        : (await known(db, "members", p.driver, isDriver))?.id;
      if (driver == null)
        return refuse("Choose a driver from the staff list");
      const supplier =
        route === "Godown → customer"
          ? ""
          : await supplierFor(db, p, p.supplier, actor);
      if (supplier == null) return refuse("Choose a supplier from the list");
      if (route !== "Quarry → godown") {
        const l = await need(db, "loads", p.load);
        if (l.cancelled) return refuse("The bill for this load was cancelled");
        const stop = deliveryStop(await deliveryOf(db, l, policy));
        if (stop) return refuse(stop);
      }
      if (!(await reference(db, "dispatch", slip, id)))
        return review("Dispatch slip already used");
      const v = await need(db, "vehicles", p.vehicle);
      if (route !== "Quarry → godown") {
        const l = await need(db, "loads", p.load);
        assert(
          l.material === m.id &&
            l.quantity > 0 &&
            sentOut(l) + q <= l.quantity,
          "Dispatch exceeds billed load or material differs",
        );
        db.set("loads", l.id, { ...l, dispatched: (l.dispatched || 0) + q });
      }
      if (policy.requireTransport)
        assert(note(p.transportDoc), "Transport document required");
      if (route === "Godown → customer") {
        assert(!m.blocked, "Stock is under review");
        if (p.reserve) {
          const r = await need(db, "stockHolds", p.reserve);
          assert(
            r.day === day &&
              r.device === actor.device &&
              r.material === m.id &&
              r.remaining >= q,
            "Invalid stock reservation",
          );
          db.set("stockHolds", r.id, { ...r, remaining: r.remaining - q });
        } else {
          assert(!e.offline, "Offline dispatch needs reserved stock");
          assert(
            m.quantity -
              (await reserveTotal(db, "stockHolds", "material", m.id)) >=
              q,
            "Insufficient stock",
          );
        }
        assert(m.quantity >= q, "Insufficient stock");
        db.set("stock", m.id, { ...m, quantity: m.quantity - q });
      }
      if (supplier) {
        const s = await db.get("suppliers", supplier);
        db.set("suppliers", supplier, {
          ...s,
          due: (s?.due || 0) + money(p.cost || 0) + money(p.freight || 0),
        });
      }
      db.set("trips", id, {
        ...p,
        driver,
        outsideDriver,
        supplier,
        vehicle: v.id,
        ref: slip,
        day,
        status: "Dispatched",
      });
      break;
    }
    case "deliver": {
      const t = await need(db, "trips", p.ref);
      assert(
        t.status === "Dispatched" &&
          (actor.role !== "driver" || t.driver === actor.uid),
        "Trip unavailable",
      );
      assert(note(p.evidence), "Enter receiver or returned slip");
      if (t.route === "Quarry → godown") {
        const s = await need(db, "stock", t.material);
        db.set("stock", s.id, { ...s, quantity: s.quantity + t.quantity });
      }
      db.set("trips", t.id, {
        ...t,
        status: "Delivered",
        evidence: note(p.evidence),
        receivedAt: now,
      });
      break;
    }
    case "discrepancy": {
      const s = await need(db, "stock", p.material);
      assert(qty(p.quantity) && note(p.reason), "Enter observed movement");
      db.set("stock", s.id, { ...s, blocked: true });
      return review("Observed stock discrepancy");
    }
    case "adjust":
    case "returnStock": {
      const s = await need(db, "stock", p.material);
      assert(note(p.reason), "Explain the stock change");
      if (type === "returnStock" && p.load) {
        const l = await need(db, "loads", p.load);
        assert(l.material === s.id, "This load carried another material");
        assert(
          qty(p.quantity) <= sentOut(l),
          "This is more than was sent for the load",
        );
        db.set("loads", l.id, {
          ...l,
          returned: (l.returned || 0) + p.quantity,
        });
      }
      const q =
        type === "adjust" ? num(p.quantity) : s.quantity + qty(p.quantity);
      assert(
        Number.isSafeInteger(q) &&
          q >= (await reserveTotal(db, "stockHolds", "material", s.id)),
        "Quantity below active reservations",
      );
      db.set("stock", s.id, { ...s, quantity: q, blocked: false });
      break;
    }
    case "worker": {
      const typed = name(p.worker),
        w = await known(db, "workers", typed),
        worker = w?.id || typed;
      const paid = (await db.where("payouts", "subject", worker))
        .filter((x) => x.kind === "Wages")
        .reduce((a, x) => a + x.amount, 0);
      db.set("workers", worker, {
        due: w?.due ?? -paid,
        rate: money(p.rate),
        basis: option(p.basis, ["Day", "Load", "Trip", "Hour"]),
        standby: p.standby == null ? null : money(p.standby),
      });
      break;
    }
    case "wage": {
      const w = await need(db, "workers", p.worker);
      const ref = name(p.ref);
      if (!(await reference(db, "work-" + w.id, ref, id)))
        return review("Work reference already paid or earned");
      const kind = option(p.kind, ["Full", "Half", "Idle", "Measured"]);
      if (kind === "Idle" && w.standby == null)
        return review("Idle day needs a standby agreement");
      assert(
        kind === "Idle" ||
          (w.basis === "Day" ? kind !== "Measured" : kind === "Measured"),
        "Work measurement must match wage basis",
      );
      const amount =
        kind === "Idle"
          ? w.standby
          : Math.round(
              w.rate *
                (kind === "Half"
                  ? 0.5
                  : kind === "Full"
                    ? 1
                    : qty(p.quantity) / 1000),
            );
      db.set("workers", w.id, { ...w, due: w.due + amount });
      db.set("wages", id, { worker: w.id, day, kind, ref, amount });
      break;
    }
    case "vehicle": {
      const v = name(p.vehicle);
      db.set("vehicles", v, {
        kind: option(p.kind, ["Tractor", "Lorry", "JCB"]),
        ownership: option(p.ownership, ["Owned", "Hired"]),
      });
      break;
    }
    case "hire": {
      const v = await need(db, "vehicles", p.vehicle),
        start = date(p.start),
        end = date(p.end);
      assert(start <= end, "Invalid booking dates");
      const status = option(p.status, [
        "Enquiry",
        "Booked",
        "Completed",
        "Cancelled",
      ]);
      const ref = name(p.ref);
      const prior = await db.get("hires", ref);
      assert(
        !prior || prior.vehicle === v.id,
        "Booking belongs to another vehicle",
      );
      if (status === "Booked") {
        const conflict = (await db.where("hires", "vehicle", v.id)).some(
          (h) =>
            h.id !== ref &&
            h.status === "Booked" &&
            h.start <= end &&
            start <= h.end,
        );
        assert(!conflict, "Vehicle already booked");
      }
      db.set("hires", ref, {
        vehicle: v.id,
        customer: name(p.customer),
        start,
        end,
        status,
        followUp: p.followUp ? date(p.followUp) : "",
        amount: money(p.amount || 0),
        day,
      });
      break;
    }
    case "messageRetry": {
      const msg = await need(db, "messages", p.ref);
      assert(msg.status === "failed", "Only failed messages can be retried");
      db.set("messages", msg.id, { ...msg, status: "queued", attempts: 0 });
      break;
    }
    case "refund": {
      const r = await need(db, "receipts", p.ref),
        amount = positive(p.amount);
      assert(
        note(p.reason) && r.verified && r.available >= amount,
        "Refund requires unapplied funds and reason",
      );
      assert(!(await onWaitingBill(db, r)), decideFirst);
      db.set("receipts", r.id, {
        ...r,
        available: r.available - amount,
        refunded: (r.refunded || 0) + amount,
        refunds: [...(r.refunds || []), { amount, day, at: now }],
      });
      await fund(db, "drawer", -amount);
      break;
    }
    case "writeoff": {
      const l = await headOf(db, await need(db, "loads", p.ref)),
        amount = positive(p.amount);
      assert(
        note(p.reason) && l.due >= amount,
        "Explain a write-off within the balance",
      );
      db.set("loads", l.id, {
        ...l,
        due: l.due - amount,
        writtenOff: (l.writtenOff || 0) + amount,
        writeOffs: [...(l.writeOffs || []), { amount, day, at: now }],
      });
      break;
    }
    case "cancelBill": {
      const first = await need(db, "loads", p.ref);
      assert(note(p.reason), "Enter the reason");
      assert(!first.cancelled, "This bill is already cancelled");
      const lines = (await db.where("loads", "bill", first.bill)).filter(
        (l) => l.customer === first.customer && !l.cancelled,
      );
      assert(
        lines.every((l) => sentOut(l) === 0),
        "Record the returned stock against this bill’s load first",
      );
      const ids = lines.map((l) => l.id);
      for (const l of lines) {
        // Credit reserved for a phone comes back only while that phone can still use it.
        const r = l.credit ? await db.get("reservations", l.reserve) : null;
        if (
          r?.day === day &&
          !r.released &&
          !signedOff(await db.get("devices", r.device), day)
        )
          db.set("reservations", r.id, {
            ...r,
            remaining: r.remaining + l.credit,
          });
        for (const trip of await db.where("trips", "load", l.id))
          if (trip.status === "Dispatched")
            db.set("trips", trip.id, { ...trip, status: "Returned" });
        db.set("loads", l.id, {
          ...l,
          due: 0,
          cancelled: id,
          cancelledOn: day,
          cancelledAt: now,
          cancelReason: note(p.reason),
        });
      }
      for (const job of await db.where("jobs", "bill", first.bill))
        db.set("jobs", job.id, { ...job, cancelled: id });
      const claim = key("bill", first.bill);
      db.set("refs", claim, {
        ...(await db.get("refs", claim)),
        customer: first.customer,
        cancelled: true,
      });
      // The shop still holds the money, so it becomes the customer's advance.
      for (const r of await db.where("receipts", "customer", first.customer)) {
        const freed = ids.reduce((n, x) => n + (r.allocations[x] || 0), 0);
        if (!freed && !ids.includes(r.target)) continue;
        db.set("receipts", r.id, {
          ...r,
          available: r.available + freed,
          target: ids.includes(r.target) ? "" : r.target,
          allocations: Object.fromEntries(
            Object.entries(r.allocations).filter(([x]) => !ids.includes(x)),
          ),
        });
      }
      await allocate(db, first.customer);
      break;
    }
    case "notReceived":
    case "reverseReceipt": {
      const r = await need(db, "receipts", p.ref),
        missing = type === "notReceived";
      assert(!r.reversed, "This receipt is already reversed");
      if (missing)
        assert(r.mode !== "Cash" && !r.verified, "Only a UPI or Bank payment that is not verified can be marked as not received");
      else {
        assert(note(p.reason), "Enter the reason");
        assert(!r.refunded, "A receipt that was refunded cannot be reversed");
        assert(!(await onWaitingBill(db, r)), decideFirst);
      }
      const closedShort = r.mode === "Cash" ? money(p.closedShort || 0) : 0,
        closedExtra = r.mode === "Cash" ? money(p.closedExtra || 0) : 0;
      const closedOn = {};
      if (closedShort || closedExtra) {
        const side = closedShort ? "short" : "extra";
        let left = closedShort || closedExtra;
        // Note which close each part came from, so it cannot be used again.
        closedOn[side] = {};
        for (const [closed, amount] of openDifferences(
          await db.all("days"),
          await db.all("receipts"),
          r,
          side,
        )) {
          const part = Math.min(left, amount);
          if (part) closedOn[side][closed] = part;
          left -= part;
        }
        assert(
          !(closedShort && closedExtra) && closedShort <= r.amount && !left,
          "This does not match the difference recorded at the day close",
        );
      }
      if (r.mode === "Cash") {
        let cash = r.amount - closedShort + closedExtra;
        const holder =
          r.fund ||
          ((await db.get("members", r.collector))?.role === "driver"
            ? r.collector
            : "drawer");
        if (holder !== "drawer") {
          // The driver may already have handed over some of it.
          const held = (await db.get("funds", holder))?.balance || 0,
            part = Math.min(cash, Math.max(0, held));
          if (part) await fund(db, holder, -part);
          cash -= part;
        }
        if (cash) await fund(db, "drawer", -cash);
      }
      for (const [load, amount] of Object.entries(r.allocations)) {
        const l = await need(db, "loads", load);
        db.set("loads", l.id, { ...l, due: l.due + amount });
      }
      db.set("receipts", r.id, {
        ...r,
        available: 0,
        allocations: {},
        reversed: id,
        reversedOn: day,
        reversedAt: now,
        reverseReason: note(p.reason),
        ...(missing && { notReceived: true, decidedBy: actor.uid, decidedAt: now }),
        closedShort,
        closedExtra,
        closedOn,
      });
      await allocate(db, r.customer);
      break;
    }
    case "approveBill":
    case "refuseBill": {
      const w = await need(db, "approvals", p.ref);
      assert(w.status === "waiting", "This bill was already decided");
      const { load } = w.details,
        dueDate = date(p.dueDate || w.dueDate),
        decided = { decidedBy: actor.uid, decidedAt: now, decision: id, reason: note(p.reason) };
      if (type === "refuseBill") {
        // The customer may want this money back, so it does not pay other dues by itself.
        for (const r of await db.where("receipts", "target", load))
          db.set("receipts", r.id, { ...r, target: "", held: true });
        db.set("approvals", w.id, { ...w, ...decided, status: "refused", amount: w.unpaid });
        break;
      }
      const taken = await db.where("receipts", "customer", w.customer),
        pending = pendingFor(w, taken),
        amount = waitingAmount(w, taken);
      assert(
        p.amount == null || p.amount === amount,
        "The unpaid amount has changed. Check the bill again",
      );
      // A number typed from the bill book is used only if it is still free.
      const typed = w.details.bill,
        claim = typed && (await db.get("refs", key("bill", typed)));
      const bill =
        typed && !claim?.cancelled && !(w.details.job && claim) && !billTaken(claim, w.customer, day)
          ? typed
          : await billNumber(db);
      const approval = { by: actor.uid, at: now, amount, dueDate, event: id };
      await postBill(
        db,
        bill,
        {
          ...w.details,
          dueDate,
          granted: amount,
          approval,
          ...(pending && { awaiting: pending.id }),
        },
        day,
        madeAt,
      );
      db.set("approvals", w.id, { ...w, ...decided, status: "approved", amount, dueDate, bill });
      await allocate(db, w.customer);
      break;
    }
    case "allowDelivery": {
      const l = await headOf(db, await need(db, "loads", p.ref)),
        dueDate = date(p.dueDate || l.dueDate);
      assert(
        (await deliveryOf(db, l, policy)) !== "clear",
        "This bill has no unverified payment",
      );
      const c = await account(db, l.customer),
        phone = c.phone || phoneNumber(p.phone);
      assert(phone, "A phone number is needed to buy on credit");
      if (!c.phone) db.set("customers", c.id, { ...c, phone });
      db.set("loads", l.id, {
        ...l,
        dueDate,
        release: { by: actor.uid, at: now, amount: l.due - (l.granted || 0), dueDate, event: id },
      });
      break;
    }
    case "useAdvance": {
      const r = await need(db, "receipts", p.ref);
      assert(r.held && !r.reversed, "This money is not kept apart");
      db.set("receipts", r.id, { ...r, held: false });
      await allocate(db, r.customer);
      break;
    }
  }
  // Remember how much cash each day added, so a day can be closed after the next one starts.
  const moved = (await drawer()) - drawerBefore;
  if (moved) {
    const saved = await db.get("days", day);
    db.set("days", day, { ...saved, cash: (saved.cash || 0) + moved });
  }
  return record(status);
}
const decideFirst = "Approve or refuse the waiting bill first";
const onWaitingBill = async (db, receipt) =>
  receipt.target &&
  (await db.where("approvals", "status", "waiting")).some(
    (w) => w.details.load === receipt.target,
  );
// Other payments with this number. A receipt that was reversed frees its number.
const sameNumber = async (db, ref, id) =>
  ref ? (await db.where("receipts", "bankRef", ref)).filter((r) => r.id !== id && !r.reversed) : [];
function payDays(v) {
  assert(Number.isInteger(v) && v >= 0 && v <= 365, "Days to pay must be 0 to 365");
  return v;
}
async function receive(db, p, actor, id, day, at, reviewable, madeAt = at) {
  const c = await account(db, p.customer),
    amount = positive(p.amount),
    mode = option(p.mode, ["Cash", "UPI", "Bank"]);
  if (
    actor.role === "driver" &&
    actor.uid !== c.collector &&
    !c.collectors?.includes(actor.uid)
  ) {
    const trips = await db.where("trips", "driver", actor.uid);
    let assigned = false;
    for (const trip of trips) {
      if (trip.load && (await db.get("loads", trip.load))?.customer === c.id) {
        assigned = true;
        break;
      }
    }
    assert(
      assigned,
      "Customer collection has not been assigned to this driver",
    );
  }
  const b = await need(db, "books", p.book);
  assert(b.collector === actor.uid, "Use your assigned receipt book");
  if (p.automatic) {
    assert(
      !b.issuingDevice || b.issuingDevice === actor.device,
      "Choose the receipt book assigned to this device",
    );
    b.issuingDevice = actor.device;
  }
  assert(
    Number.isInteger(p.serial) && p.serial >= b.start && p.serial <= b.end,
    "Slip outside assigned book",
  );
  if (b.used[p.serial]) {
    if (reviewable) return "Receipt slip already used";
    throw new Error("Receipt slip already used");
  }
  // The money may still be real, so the same number is only marked for the owner.
  const bankRef = mode === "Cash" ? "" : bankNumber(p.bankRef),
    [same] = await sameNumber(db, bankRef, id);
  // Money sent for a bill that has since been cancelled becomes an advance.
  const chosen = p.target ? await headOf(db, await db.get("loads", name(p.target))) : null,
    target = chosen?.id || (p.target ? name(p.target) : ""),
    cancelled = chosen?.cancelled;
  const holder = actor.role === "driver" ? actor.uid : "drawer";
  b.used[p.serial] = id;
  db.set("books", b.id, { ...b, last: Math.max(b.last, p.serial), day });
  const receipt = {
    customer: c.id,
    amount,
    available: amount,
    target: cancelled ? "" : target,
    allocations: {},
    mode,
    fund: holder,
    verified: mode === "Cash",
    book: b.id,
    serial: p.serial,
    collector: actor.uid,
    day,
    seq: at,
    at: madeAt,
    bankRef,
    ...(same && { sameRef: same.id }),
  };
  db.set("receipts", id, receipt);
  if (mode === "Cash")
    await fund(db, holder, amount);
  if (c.sms && c.phone)
    db.set("messages", id, {
      status: "queued",
      phone: c.phone,
      amount,
      receipt: b.id + "-" + p.serial,
      attempts: 0,
      day,
    });
  return "";
}

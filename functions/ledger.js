// The same posting rules drive the practice ledger and the transactional server.
export const roles = {
  renameCustomer: ["owner"],
  customer: ["owner"],
  opening: ["owner"],
  book: ["owner"],
  voidSlip: ["owner"],
  policy: ["owner"],
  reserveCredit: ["owner"],
  releaseCredit: ["owner"],
  sale: ["cashier", "owner"],
  receipt: ["driver", "cashier", "owner"],
  verify: ["owner", "deputy"],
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
// What each role may see. The server sends only this, and the demo shows the same.
export async function viewFor(db, { role, uid, device }) {
  const data = emptyData();
  for (const t of allTables) {
    if (["refs", "evidence", "messages"].includes(t)) continue;
    // A cashier pays wages, so they choose a worker but do not see rates or dues.
    if (t === "workers" && role === "cashier") {
      for (const { id } of await db.all(t)) data.workers[id] = { id };
      continue;
    }
    if (
      role !== "owner" &&
      ["reviews", "wages", "workers", "costs"].includes(t)
    )
      continue;
    if (
      role === "driver" &&
      ![
        "trips",
        "receipts",
        "books",
        "funds",
        "devices",
        "members",
        "events",
        "customers",
      ].includes(t)
    )
      continue;
    for (const saved of await db.all(t)) {
        const row = structuredClone(saved);
      if (role === "driver") {
        const allowed =
          t === "customers"
            ? row.collector === uid || row.collectors?.includes(uid)
            : t === "devices"
              ? row.id === device
              : ["funds", "members"].includes(t)
                ? row.id === uid
                : t === "trips"
                  ? row.driver === uid
                  : t === "events"
                    ? row.uid === uid
                    : row.collector === uid;
        if (!allowed) continue;
        if (t === "customers") {
          data.customers[row.id] = { id: row.id, name: row.name };
          continue;
        }
      }
      if (
        role === "cashier" &&
        ((t === "funds" && row.id === "drawer") ||
          (t === "events" && row.uid !== uid))
      )
        continue;
      if (role !== "owner") {
        if (t === "customers") delete row.phone;
        if (t === "events") {
          delete row.fingerprint;
          if (row.p) delete row.p.phone;
        }
      }
      data[t][row.id] = row;
    }
  }
  if (role === "driver") {
    // The app hides the trips page until it knows the shop has reached that stage.
    const { stage } = (await db.get("settings", "shop")) || {};
    data.settings.shop = { id: "shop", stage };
    for (const trip of Object.values(data.trips)) {
      if (!trip.load) continue;
      const load = await db.get("loads", trip.load);
      if (load) {
        data.loads[load.id] = Object.fromEntries(
          [
            "id",
            "customer",
            "site",
            "material",
            "quantity",
            "unit",
            "bill",
            "due",
            "total",
            "day",
          ].map((k) => [k, load[k]]),
        );
        const c = await db.get("customers", load.customer);
        if (c) data.customers[c.id] = { id: c.id, name: c.name };
      }
    }
  }
  return data;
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
async function reference(db, kind, ref, id) {
  const k = key(kind, name(ref));
  const old = await db.get("refs", k);
  if (old && !old.released) return false;
  db.set("refs", k, { event: id });
  return true;
}
const sum = (rows, field) => rows.reduce((n, r) => n + (r[field] || 0), 0);
// A correction counts on the day it is made, so the totals of a closed day never change.
export function salesOn(data, day) {
  const loads = Object.values(data.loads);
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
export function closedDifference(days, receipts, receipt) {
  const closes = days.filter((d) => d.status === "final" && d.id >= receipt.day),
    used = receipts.filter((r) => r.reversed && r.day >= receipt.day);
  const total = (sign) =>
    closes.reduce((n, d) => n + Math.max(0, sign * (d.variance || 0)), 0);
  return {
    short: Math.max(0, total(-1) - sum(used, "closedShort")),
    extra: Math.max(0, total(1) - sum(used, "closedExtra")),
  };
}
const sentOut = (load) => (load.dispatched || 0) - (load.returned || 0);
async function reserveTotal(db, t, field, v) {
  return (await db.where(t, field, v)).reduce((n, r) => n + r.remaining, 0);
}
async function allocate(db, customer) {
  const receipts = (await db.where("receipts", "customer", customer))
    .filter((r) => r.available > 0 && r.verified)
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
}
async function customerAvailable(db, c, day) {
  const loads = await db.where("loads", "customer", c.id);
  return {
    free:
      c.limit -
      loads.reduce((a, x) => a + x.due, 0) -
      (await reserveTotal(db, "reservations", "customer", c.id)),
    overdue: loads.some((x) => x.due > 0 && x.dueDate < day),
  };
}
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
  const old = await db.get("events", id);
  if (old) {
    assert(
      old.uid === actor.uid &&
        old.device === actor.device &&
        old.fingerprint === JSON.stringify([day, type, p]),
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
    fingerprint: JSON.stringify([day, type, p]),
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
    assert(e.format !== 2 || e.offline, message);
    return review(message);
  }
  if (d.status === "final" || (day < today && !(await db.get("days", day))))
    return review("Late entry for a closed or prior day");
  const activeDay = await db.get("settings", "activeDay");
  if (activeDay && activeDay.day !== day) {
    const previous = await db.get("days", activeDay.day);
    if (day < activeDay.day)
      return review("Late entry for a closed or prior day");
    assert(
      previous?.status === "final",
      "Finish the previous business day first",
    );
  }
  db.set("settings", "activeDay", { day });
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
    db.set("devices", actor.device, { ...dev, lastDay: day, submitted: "" });
  }
  switch (type) {
    case "policy":
      db.set("settings", "shop", {
        ...policy,
        stage: option(p.stage || policy.stage || "1a", stages),
        requireInvoice: !!p.requireInvoice,
        requireTransport: !!p.requireTransport,
        scope: option(p.scope, ["Pilot", "Whole shop"]),
      });
      break;
    case "customer": {
      const entered = name(p.customer);
      const customer =
        (await db.where("customers", "name", entered))[0]?.id || entered;
      const previous = await db.get("customers", customer);
      const phone = String(p.phone || "").trim();
      assert(
        !phone || /^\+?[0-9]{10,15}$/.test(phone),
        "Invalid receipt phone",
      );
      assert(!p.sms || phone, "A verified number is required");
      db.set("customers", customer, {
        ...previous,
        name: previous?.name || customer,
        limit: money(p.limit),
        phone,
        sms: !!p.sms,
        collector: p.collector ? name(p.collector) : "",
      });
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
      assert(!a.overdue || note(p.reason), "Owner must explain overdue credit");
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
        device.submitted === r.day || (!device.active && note(p.reason)),
        "Reconcile the device before releasing the reservation",
      );
      db.set(t, r.id, { ...r, remaining: 0, released: true });
      break;
    }
    case "sale": {
      const customerId = name(p.customer);
      let c = await db.get("customers", customerId);
      if (!c && p.newCustomer === true) {
        c = (await db.where("customers", "name", customerId))[0];
        if (!c) {
          c = { id: customerId, name: customerId, limit: 0, phone: "", sms: false, collector: "" };
          db.set("customers", customerId, c);
        }
      }
      assert(c, "Customer not found");
      const bill = await billNumber(db, p.bill);
      const load = name(p.load);
      assert(!(await db.get("loads", load)), "Load reference already billed");
      const billClaim = await db.get("refs", key("bill", bill));
      if (billClaim?.cancelled)
        return refuse("This bill was cancelled. Use a new bill number");
      assert(
        !billClaim || (billClaim.customer === c.id && !billClaim.exclusive && (!billClaim.day || billClaim.day === day)),
        "Bill already belongs to another customer",
      );
      db.set("refs", key("bill", bill), { customer: c.id, day });
      const q = qty(p.quantity),
        rate = money(p.rate),
        delivery = money(p.delivery || 0),
        tax = money(p.tax || 0);
      const total = positive(Math.round((q * rate) / 1000) + delivery + tax);
      assert(
        !policy.requireInvoice || note(p.invoiceDoc),
        "Invoice registration document required",
      );
      const material = await need(db, "stock", p.material);
      assert(material.unit === p.unit, "Use the registered stock unit");
      if (actor.role === "cashier")
        assert(
          material.rate != null && material.rate === rate,
          "Use the owner-approved material rate",
        );
      const paid = money(p.paid || 0);
      assert(paid <= total, "Payment exceeds bill");
      const advance = e.offline
        ? 0
        : (await db.where("receipts", "customer", c.id))
            .filter((r) => r.verified && (!r.target || r.target === load))
            .reduce((n, r) => n + r.available, 0);
      const credit = Math.max(0, total - paid - advance);
      if (credit) {
        if (p.reserve) {
          const r = await need(db, "reservations", p.reserve);
          assert(
            r.device === actor.device &&
              r.customer === c.id &&
              r.day === day &&
              r.remaining >= credit,
            "Insufficient device credit allowance",
          );
          db.set("reservations", r.id, {
            ...r,
            remaining: r.remaining - credit,
          });
        } else {
          assert(!e.offline, "Offline credit requires a reservation");
          const a = await customerAvailable(db, c, day);
          assert(
            a.free >= credit && !a.overdue,
            "Credit requires owner approval",
          );
        }
      }
      db.set("loads", load, {
        bill,
        customer: c.id,
        site: name(p.site),
        material: name(p.material),
        unit: name(p.unit),
        quantity: q,
        rate,
        delivery,
        tax,
        total,
        due: total,
        dueDate: date(p.dueDate),
        day,
        invoiceDoc: note(p.invoiceDoc),
        ...(credit && p.reserve ? { reserve: p.reserve, credit } : {}),
      });
      if (paid) {
        await receive(
          db,
          { ...p, amount: paid, mode: "Cash", target: load },
          actor,
          id,
          day,
          now,
          false,
        );
      }
      await allocate(db, c.id);
      break;
    }
    case "receipt": {
      const result = await receive(db, p, actor, id, day, now, true);
      if (result) return review(result);
      await allocate(db, p.customer);
      break;
    }
    case "verify": {
      const r = await need(db, "receipts", p.ref);
      assert(!r.reversed, "This receipt was reversed");
      assert(
        !r.verified && note(p.bankRef),
        "Unverified digital receipt and bank reference required",
      );
      if (!(await reference(db, "bankMatch", p.bankRef, r.id)))
        return review("Bank match already used");
      db.set("receipts", r.id, { ...r, verified: true, bankMatch: p.bankRef });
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
      d.counted = money(p.amount);
      d.countedBy = actor.uid;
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
      const devices = (await db.all("devices")).filter(
        (x) => x.active && x.expected !== false && x.submitted !== day,
      );
      const gaps = [];
      for (const b of await db.all("books"))
        for (let n = b.start; n <= b.last; n++)
          if (!b.used[n]) gaps.push(b.id + "-" + n);
      const expected = (await db.get("funds", "drawer"))?.balance || 0;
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
    case "jcb": {
      const c = await account(db, p.customer),
        v = await need(db, "vehicles", p.vehicle);
      assert(
        !policy.requireInvoice || note(p.invoiceDoc),
        "Invoice registration document required",
      );
      assert(v.kind === "JCB", "Select a JCB");
      const working = num(p.minutes) - num(p.breaks || 0);
      assert(working > 0, "Working time must exceed breaks");
      const travel = num(p.travelMinutes || 0),
        km = num(p.distance || 0);
      const method = option(p.method, ["Free", "Flat", "Per km", "Per hour"]);
      const travelFee =
        method === "Free"
          ? 0
          : Math.round(
              money(p.travelRate) *
                (method === "Flat"
                  ? 1
                  : method === "Per km"
                    ? km
                    : travel / 60),
            );
      const amount = money(
        Math.round((working * money(p.rate)) / 60) + travelFee,
      );
      const bill = await billNumber(db, p.bill);
      assert(!(await db.get("refs", key("bill", bill))) &&
        !(await db.where("loads", "bill", bill)).length, "Bill reference already used");
      db.set("refs", key("bill", bill), { customer: c.id, day, exclusive: true });
      assert(!(await db.get("loads", bill)), "Bill reference already used");
      const a = await customerAvailable(db, c, day);
      assert(
        !e.offline && a.free >= amount && !a.overdue,
        "Post JCB billing online with approved credit",
      );
      db.set("jobs", id, { ...p, bill, day, working, travelFee, amount });
      db.set("loads", bill, {
        customer: c.id,
        bill,
        site: name(p.site),
        material: "JCB",
        working,
        travelFee,
        rate: p.rate,
        unit: "hour",
        quantity: Math.round(working * 1000 / 60),
        day,
        total: amount,
        due: amount,
        dueDate: date(p.dueDate),
      });
      await allocate(db, c.id);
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
      db.set("receipts", r.id, {
        ...r,
        available: r.available - amount,
        refunded: (r.refunded || 0) + amount,
      });
      await fund(db, "drawer", -amount);
      break;
    }
    case "writeoff": {
      const l = await need(db, "loads", p.ref),
        amount = positive(p.amount);
      assert(
        note(p.reason) && l.due >= amount,
        "Explain a write-off within the balance",
      );
      db.set("loads", l.id, {
        ...l,
        due: l.due - amount,
        writtenOff: (l.writtenOff || 0) + amount,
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
          (await db.get("devices", r.device))?.submitted !== day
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
    case "reverseReceipt": {
      const r = await need(db, "receipts", p.ref);
      assert(note(p.reason), "Enter the reason");
      assert(!r.reversed, "This receipt is already reversed");
      assert(!r.refunded, "A receipt that was refunded cannot be reversed");
      const closedShort = r.mode === "Cash" ? money(p.closedShort || 0) : 0,
        closedExtra = r.mode === "Cash" ? money(p.closedExtra || 0) : 0;
      if (closedShort || closedExtra) {
        const open = closedDifference(
          await db.all("days"),
          await db.all("receipts"),
          r,
        );
        assert(
          !(closedShort && closedExtra) &&
            closedShort <= Math.min(r.amount, open.short) &&
            closedExtra <= open.extra,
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
      // The correct receipt may carry the same bank reference.
      for (const [kind, ref] of [
        ["bank", r.bankRef],
        ["bankMatch", r.bankMatch],
      ]) {
        const claim = r.mode !== "Cash" && ref && key(kind, name(ref));
        if (claim && (await db.get("refs", claim))?.event === r.id)
          db.set("refs", claim, { event: r.id, released: true });
      }
      db.set("receipts", r.id, {
        ...r,
        available: 0,
        allocations: {},
        reversed: id,
        reversedOn: day,
        reverseReason: note(p.reason),
        closedShort,
        closedExtra,
      });
      await allocate(db, r.customer);
      break;
    }
  }
  return record("posted");
}
async function receive(db, p, actor, id, day, at, reviewable) {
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
  if (mode !== "Cash" && !(await reference(db, "bank", p.bankRef, id))) {
    if (reviewable) return "Bank reference already used";
    throw new Error("Bank reference already used");
  }
  // Money sent for a bill that has since been cancelled becomes an advance.
  const target = p.target ? name(p.target) : "",
    cancelled = target && (await db.get("loads", target))?.cancelled;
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
    bankRef: note(p.bankRef),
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

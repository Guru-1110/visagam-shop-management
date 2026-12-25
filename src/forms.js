import { closedDifference, deliveryStop, isOldBalance, languages, printSizes } from "../functions/ledger.js";
import { billMoney, billsOf, deliveryFor, waitingFor } from "./bills.js";
import { say } from "./messages.js";
import { deviceName, personName, withNames } from "./names.js";
// Labels are shared by the forms, tables and receipt print view.
export const labels = {
  displayName: ["Customer name", "வாடிக்கையாளர் பெயர்"],
  replacement: ["Replacement entry ID", "மாற்றுப் பதிவு எண்"],
  stage: ["Enabled release", "செயலில் உள்ள பதிப்பு"],
  customer: ["Customer", "வாடிக்கையாளர்"],
  site: ["Delivery site", "கட்டுமான இடம்"],
  material: ["Material", "பொருள்"],
  quantity: ["Quantity", "அளவு"],
  rate: ["Rate (₹)", "விலை (₹)"],
  unit: ["Unit", "அலகு"],
  bill: ["Bill-book number", "பில் எண்"],
  load: ["Load reference", "லோடு எண்"],
  delivery: ["Delivery charge (₹)", "போக்குவரத்து கட்டணம் (₹)"],
  tax: ["Tax amount (₹)", "வரி (₹)"],
  paid: ["Cash received now (₹)", "இப்போது பெற்ற பணம் (₹)"],
  dueDate: ["Due date", "கெடு தேதி"],
  reserve: ["Reservation", "முன்பதிவு"],
  invoiceDoc: ["Invoice document reference", "விலைப்பட்டியல் ஆவண எண்"],
  book: ["Slip book", "ரசீது புத்தகம்"],
  serial: ["Slip number", "ரசீது எண்"],
  amount: ["Amount (₹)", "தொகை (₹)"],
  mode: ["Payment method", "பணம் செலுத்தும் முறை"],
  target: ["Apply to bill", "எந்த பில்லுக்கு வரவு"],
  bankRef: ["UPI or bank reference", "யூபிஐ / வங்கி எண்"],
  from: ["Cash held by", "பணம் வைத்திருப்பவர்"],
  ref: ["Reference", "குறிப்பு எண்"],
  kind: ["Category", "வகை"],
  subject: ["Payee or account", "பெறுநர் அல்லது கணக்கு"],
  note: ["Note", "குறிப்பு"],
  reason: ["Reason", "காரணம்"],
  date: ["Promised date", "வாக்குறுதி தேதி"],
  limit: ["Credit limit (₹)", "கடன் வரம்பு (₹)"],
  phone: ["Verified phone", "சரிபார்த்த எண்"],
  sms: ["Send SMS receipts", "SMS ரசீது அனுப்பு"],
  lang: ["Message language", "செய்தி மொழி"],
  start: ["Start", "தொடக்கம்"],
  end: ["End", "முடிவு"],
  collector: ["Collector", "வசூலிப்பவர்"],
  forDevice: ["Designated device", "சாதனம்"],
  vehicle: ["Vehicle", "வாகனம்"],
  driver: ["Driver", "ஓட்டுநர்"],
  outsideDriver: ["Outside driver’s name", "வெளி ஓட்டுநர் பெயர்"],
  newSupplier: ["New supplier’s name", "புதிய வழங்குநர் பெயர்"],
  route: ["Route", "வழி"],
  supplier: ["Supplier", "வழங்குநர்"],
  cost: ["Purchase cost (₹)", "கொள்முதல் செலவு (₹)"],
  freight: ["Supplier freight (₹)", "சரக்குக் கட்டணம் (₹)"],
  transportDoc: ["Transport document reference", "போக்குவரத்து ஆவண எண்"],
  evidence: ["Receiver or returned slip", "பெறுநர் அல்லது சீட்டு"],
  worker: ["Worker", "பணியாளர்"],
  basis: ["Wage basis", "கூலி முறை"],
  standby: ["Idle-day agreement (₹)", "வேலை இல்லாத நாள் கூலி (₹)"],
  minutes: ["Minutes on site", "இடத்தில் நிமிடங்கள்"],
  breaks: ["Break minutes", "இடைவேளை நிமிடங்கள்"],
  travelMinutes: ["Travel minutes", "பயண நிமிடங்கள்"],
  distance: ["Distance (km)", "தூரம் (கி.மீ.)"],
  method: ["Travel pricing", "பயணக் கட்டண முறை"],
  travelRate: ["Travel rate (₹)", "பயண விலை (₹)"],
  ownership: ["Ownership", "உரிமை"],
  status: ["Booking status", "பதிவு நிலை"],
  followUp: ["Follow-up date", "தொடர்பு தேதி"],
  ownerSign: ["Owner sign-off reference", "உரிமையாளர் ஒப்புதல்"],
  accountant: ["Accountant verification reference", "கணக்காளர் ஒப்புதல்"],
  scope: ["Reporting scope", "அறிக்கை வரம்பு"],
  requireInvoice: [
    "Require invoice registration reference",
    "விலைப்பட்டியல் பதிவு அவசியம்",
  ],
  requireTransport: ["Require transport document", "போக்குவரத்து ஆவணம் அவசியம்"],
  alreadyCounted: [
    "Already in the signed drawer count",
    "ஏற்கெனவே பண எண்ணிக்கையில் உள்ளது",
  ],
  digital: ["UPI or Bank received (₹)", "யூபிஐ / வங்கி மூலம் பெற்றது (₹)"],
  digitalMode: ["Received by", "பெற்ற முறை"],
  newLimit: ["Credit limit for new customers (₹)", "புதிய வாடிக்கையாளருக்குக் கடன் வரம்பு (₹)"],
  printSize: ["Print size for bills and receipts", "பில் மற்றும் ரசீது அச்சு அளவு"],
  payDays: ["Days to pay for Pay later", "பிறகு செலுத்த நாட்கள்"],
  holdDelivery: ["Hold delivery until payment is verified", "பணம் சரிபார்க்கும் வரை விநியோகத்தை நிறுத்து"],
  askOwner: ["Ask the owner before giving credit", "கடன் தரும் முன் உரிமையாளரிடம் கேள்"],
  costType: ["Vehicle expense type", "வாகன செலவு வகை"],
  closedShort: [
    "Missing cash already recorded at a day close (₹)",
    "நாள் முடிவில் ஏற்கெனவே பதிவான பணக் குறைவு (₹)",
  ],
  closedExtra: [
    "Extra cash already recorded at a day close (₹)",
    "நாள் முடிவில் ஏற்கெனவே பதிவான கூடுதல் பணம் (₹)",
  ],
};
const f = (key, kind = "text", source, optional = false, show) => ({
  key,
  kind,
  source,
  optional,
  show,
});
const n = (k) => f(k, "number"),
  cash = (k, optional = false, show) => f(k, "money", null, optional, show),
  q = (optional = false, show) =>
    f("quantity", "quantity", null, optional, show),
  s = (k, source, optional = false, show) =>
    f(k, "select", source, optional, show),
  // Starts empty, so nobody is paid or sent out by an unnoticed first choice.
  pick = (k, source, show) => ({ ...s(k, source, false, show), blank: true }),
  txt = (k, optional = false, show) => f(k, "text", null, optional, show),
  dt = (k, optional = false) => f(k, "date", null, optional),
  ck = (k) => f(k, "check"),
  custom = (k) =>
    f(
      k,
      "combo",
      k === "unit"
        ? ["unit", "cu ft", "bag", "piece", "hour", "trip"]
        : "customers",
    );
const cc = s("customer", "customers"),
  mat = s("material", "stock"),
  v = s("vehicle", "vehicles"),
  w = s("worker", "workers"),
  reason = txt("reason"),
  device = s("forDevice", "devices"),
  bk = s("book", "myBooks"),
  receiptFields = [bk, n("serial")];
const routeIn = (p) => p.route !== "Godown → customer",
  routeOut = (p) => p.route !== "Quarry → godown",
  kindIs = (...kinds) => (p) => kinds.includes(p.kind),
  // Choices in a list that open a box for typing a name.
  outside = "+outside",
  added = "+new";
export const typedChoices = [outside, added];
// Shown only when a close since the receipt recorded a cash difference.
const closeHas = (side) => (p, data) => {
  const r = data.receipts[p.ref];
  return (
    r?.mode === "Cash" &&
    closedDifference(Object.values(data.days), Object.values(data.receipts), r)[side] > 0
  );
};
const billLabel = ["Bill", "பில்"],
  receiptLabel = ["Receipt", "ரசீது"],
  phoneLabel = ["Customer’s phone number", "வாடிக்கையாளர் தொலைபேசி எண்"];
// Shown in the payment part of the bill, below the total.
const pay = (field, show, label) => ({ ...field, show, pay: true, ...(label && { label }) });
const byBank = (p) => Number(p.digital) > 0;
// The payment part is the same for materials and for JCB work.
const payment = [
  pay(cash("paid", true)),
  pay(cash("digital", true)),
  pay(s("digitalMode", ["UPI", "Bank"]), byBank),
  pay(txt("bankRef", true), byBank),
  pay(s("book", "myBooks"), (p) => Number(p.paid) > 0 || byBank(p)),
  pay(txt("phone"), (p, data) => p.payLater && billMoney(p, data).needsPhone, phoneLabel),
  pay(dt("dueDate"), (p, data) => p.payLater && billMoney(p, data).unpaid > 0),
];
// Every item on a bill has these.
export const itemFields = ["material", "unit", "quantity", "rate"];
export const forms = {
  renameCustomer: [
    ["Edit customer name", "வாடிக்கையாளர் பெயரை மாற்று"],
    [txt("displayName")],
  ],
  assignCollector: [
    ["Assign collection", "வசூல் ஒதுக்கீடு"],
    [cc, s("collector", "members")],
  ],
  sale: [
    ["New bill", "புதிய பில்"],
    [
      custom("customer"),
      txt("site"),
      mat,
      custom("unit"),
      q(),
      cash("rate"),
      txt("bill", true),
      txt("load"),
      cash("delivery", true),
      cash("tax", true),
      s("reserve", "myCredit", true, (_, data) => data.settings.shop?.askOwner),
      txt("invoiceDoc", true),
      ...payment,
    ],
  ],
  receipt: [
    ["Record payment", "பணம் பதிவு"],
    [
      cc,
      cash("amount"),
      s("mode", ["Cash", "UPI", "Bank"]),
      ...receiptFields,
      s("target", "customerBills", true),
      { ...txt("bankRef", true, (p) => p.mode !== "Cash"), always: true },
    ],
  ],
  customer: [
    ["Customer account", "வாடிக்கையாளர் கணக்கு"],
    [custom("customer"), cash("limit"), txt("phone", true), s("lang", languages), ck("sms")],
  ],
  // Decided from the payment itself, so these have only a title.
  importCustomers: [["Customer list imported", "வாடிக்கையாளர் பட்டியல் சேர்க்கப்பட்டது"], []],
  verify: [["Payment verified", "பணம் சரிபார்க்கப்பட்டது"], []],
  notReceived: [["Payment not received", "பணம் வரவில்லை"], []],
  handover: [
    ["Confirm handover", "பணம் ஒப்படைப்பு"],
    [s("from", "custody"), cash("amount")],
  ],
  payout: [
    ["Record payout", "செலவு பதிவு"],
    [
      s("kind", ["Wages", "Supplier", "Fuel", "Expense"]),
      pick("subject", "workers", kindIs("Wages")),
      pick("subject", "suppliers", kindIs("Supplier")),
      txt("subject", false, kindIs("Fuel", "Expense")),
      txt("newSupplier", false, (p) => p.kind === "Supplier" && p.subject === added),
      cash("amount"),
      txt("note", true),
    ],
  ],
  promise: [
    ["Payment promise", "பணம் தரும் தேதி"],
    [cc, dt("date"), txt("note", true)],
  ],
  book: [
    ["Assign slip book", "ரசீது புத்தகம் ஒப்படை"],
    [
      txt("book"),
      s("collector", "members"),
      s("forDevice", "devices", true),
      n("start"),
      n("end"),
    ],
  ],
  markBook: [
    ["Confirm last used slip", "கடைசி ரசீதை உறுதிசெய்"],
    [bk, n("serial")],
  ],
  voidSlip: [
    ["Void unused slip", "சீட்டை ரத்து செய்"],
    [s("book", "books"), n("serial"), reason],
  ],
  reserveCredit: [
    ["Reserve offline credit", "இணையமில்லா கடன் ஒதுக்கு"],
    [cc, device, cash("amount"), txt("reason", true)],
  ],
  releaseCredit: [
    ["Release credit reservation", "கடன் ஒதுக்கீடு விடுவி"],
    [s("ref", "reservations"), txt("reason", true)],
  ],
  refund: [
    ["Refund customer advance", "முன்பணம் திருப்பி கொடு"],
    [s("ref", "advances"), cash("amount"), reason],
  ],
  useAdvance: [
    ["Use kept money for dues", "வைத்துள்ள பணத்தை நிலுவைக்கு வரவு வை"],
    [{ ...s("ref", "keptMoney"), label: receiptLabel }],
  ],
  allowDelivery: [
    ["Allow on credit", "கடனாக அனுமதி"],
    [
      { ...s("ref", "unverifiedBills"), label: billLabel },
      dt("dueDate"),
      {
        ...txt("phone", false, (p, data) => {
          const c = data.customers[data.loads[p.ref]?.customer];
          return !c?.phone && !c?.hasPhone;
        }),
        label: phoneLabel,
      },
    ],
  ],
  // Decided from the waiting bill itself, so these have only a title.
  approveBill: [["Approve bill", "பில்லை ஏற்றுக்கொள்"], []],
  refuseBill: [["Refuse bill", "பில்லை மறு"], []],
  printed: [["Print", "அச்சிட்டது"], []],
  reminder: [["Reminder opened", "நினைவூட்டல் திறக்கப்பட்டது"], []],
  writeoff: [
    ["Write off balance", "நிலுவை தள்ளுபடி"],
    [s("ref", "openLoads"), cash("amount"), reason],
  ],
  cancelBill: [
    ["Cancel bill", "பில்லை ரத்து செய்"],
    [{ ...pick("ref", "bills"), label: billLabel }, reason],
  ],
  reverseReceipt: [
    ["Reverse receipt", "ரசீதை ரத்து செய்"],
    [
      { ...pick("ref", "reversible"), label: receiptLabel },
      reason,
      cash("closedShort", true, closeHas("short")),
      cash("closedExtra", true, closeHas("extra")),
    ],
  ],
  count: [["Count drawer", "கல்லா பணம் எண்ணு"], [cash("amount")]],
  submitDevice: [["Finish device day", "சாதன நாள் முடிவு"], []],
  close: [["Finalise day", "நாளை முடி"], [txt("reason", true)]],
  correct: [
    ["Resolve review", "ஆய்வை முடி"],
    [
      s("ref", "openReviews"),
      txt("replacement", true),
      reason,
      ck("alreadyCounted"),
    ],
  ],
  messageRetry: [
    ["Retry failed SMS", "SMS மீண்டும் அனுப்பு"],
    [s("ref", "failedMessages")],
  ],
  material: [
    ["Material setup", "பொருள் பதிவு"],
    [txt("material"), custom("unit"), cash("rate")],
  ],
  adjust: [
    ["Record stock count", "இருப்பு எண்ணிக்கை"],
    [mat, q(), reason],
  ],
  returnStock: [
    ["Receive returned stock", "திரும்பிய சரக்கு"],
    [
      mat,
      q(),
      { ...s("load", "sentLoads", true), label: ["Returned from load", "திரும்பிய லோடு"] },
      reason,
    ],
  ],
  reserveStock: [
    ["Reserve stock", "இருப்பு ஒதுக்கு"],
    [mat, q(), device],
  ],
  releaseStock: [
    ["Release stock reservation", "இருப்பு ஒதுக்கீடு விடுவி"],
    [s("ref", "stockHolds"), txt("reason", true)],
  ],
  discrepancy: [
    ["Report stock difference", "இருப்பு வேறுபாடு"],
    [mat, q(), reason],
  ],
  trip: [
    ["Dispatch load", "லோடு அனுப்பு"],
    [
      txt("ref"),
      s("route", ["Godown → customer", "Quarry → godown", "Quarry → customer"]),
      v,
      pick("driver", "drivers"),
      txt("outsideDriver", false, (p) => p.driver === outside),
      mat,
      q(),
      s("load", "loads", false, routeOut),
      pick("supplier", "suppliers", routeIn),
      txt("newSupplier", false, (p) => routeIn(p) && p.supplier === added),
      cash("cost", true, routeIn),
      cash("freight", true, routeIn),
      s("reserve", "myStock", true),
      txt("transportDoc", true),
    ],
  ],
  deliver: [
    ["Confirm delivery", "விநியோகம் உறுதிசெய்"],
    [s("ref", "outTrips"), txt("evidence")],
  ],
  worker: [
    ["Worker agreement", "பணியாளர் கூலி ஒப்பந்தம்"],
    [
      txt("worker"),
      s("basis", ["Day", "Load", "Trip", "Hour"]),
      cash("rate"),
      cash("standby", true),
    ],
  ],
  wage: [
    ["Record work earned", "ஈட்டிய கூலி பதிவு"],
    [
      w,
      s("kind", ["Full", "Half", "Idle", "Measured"]),
      txt("ref"),
      q(false, (p) => p.kind === "Measured"),
    ],
  ],
  jcb: [
    ["JCB timesheet", "JCB வேலை நேரம்"],
    [
      cc,
      txt("site"),
      s("vehicle", "jcbs"),
      txt("driver"),
      n("minutes"),
      n("breaks"),
      cash("rate"),
      n("travelMinutes"),
      n("distance"),
      s("method", ["Free", "Flat", "Per km", "Per hour"]),
      cash("travelRate", true, (p) => p.method !== "Free"),
      txt("bill", true),
      txt("invoiceDoc", true),
      ...payment,
    ],
  ],
  vehicle: [
    ["Register vehicle", "வாகனம் பதிவு"],
    [
      txt("vehicle"),
      s("kind", ["Tractor", "Lorry", "JCB"]),
      s("ownership", ["Owned", "Hired"]),
    ],
  ],
  hire: [
    ["Hire booking", "வாடகை முன்பதிவு"],
    [
      txt("ref"),
      v,
      txt("customer"),
      dt("start"),
      dt("end"),
      s("status", ["Enquiry", "Booked", "Completed", "Cancelled"]),
      dt("followUp", true),
      cash("amount", true),
    ],
  ],
  vehicleCost: [
    ["Vehicle expense", "வாகன செலவு"],
    [
      s("subject", "vehicles"),
      s("costType", ["Fuel", "Maintenance", "Outside transport"]),
      cash("amount"),
      txt("note", true),
    ],
  ],
  opening: [
    ["Opening balance", "தொடக்க இருப்பு"],
    [
      s("kind", [
        "Drawer",
        "Driver cash",
        "Customer due",
        "Supplier due",
        "Unpaid wage",
        "Godown stock",
      ]),
      txt("ref"),
      pick("subject", "staffDrivers", kindIs("Driver cash")),
      pick("subject", "customers", kindIs("Customer due")),
      pick("subject", "suppliers", kindIs("Supplier due")),
      txt("newSupplier", false, (p) => p.kind === "Supplier due" && p.subject === added),
      pick("subject", "workers", kindIs("Unpaid wage")),
      pick("subject", "stock", kindIs("Godown stock")),
      cash("amount", false, (p) => p.kind !== "Godown stock"),
      q(false, (p) => p.kind === "Godown stock"),
      f("dueDate", "date", null, false, (p) => p.kind === "Customer due"),
      txt("ownerSign"),
      txt("accountant"),
    ],
  ],
  policy: [
    ["Shop settings", "கடை அமைப்புகள்"],
    [
      s("scope", ["Pilot", "Whole shop"]),
      s("stage", ["1a", "1b", "1c", "2"]),
      cash("newLimit"),
      n("payDays"),
      s("printSize", printSizes),
      ck("holdDelivery"),
      ck("askOwner"),
      ck("requireInvoice"),
      ck("requireTransport"),
    ],
  ],
};
export const optionsTa = {
  Cash: "ரொக்கம்",
  UPI: "யூபிஐ",
  Bank: "வங்கி",
  Pilot: "சோதனை",
  "Whole shop": "முழுக் கடை",
  Day: "நாள்",
  Load: "லோடு",
  Trip: "பயணம்",
  Hour: "மணி",
  Wages: "கூலி",
  Supplier: "வழங்குநர்",
  Fuel: "எரிபொருள்",
  Expense: "செலவு",
  "Godown → customer": "கிடங்கு → வாடிக்கையாளர்",
  "Quarry → godown": "குவாரி → கிடங்கு",
  "Quarry → customer": "குவாரி → வாடிக்கையாளர்",
  Full: "முழு நாள்",
  Half: "அரை நாள்",
  Idle: "வேலை இல்லாத நாள்",
  Measured: "அளவீடு",
  Free: "இலவசம்",
  Flat: "நிலையான கட்டணம்",
  "Per km": "கி.மீ. கட்டணம்",
  "Per hour": "மணிக் கட்டணம்",
  Tractor: "டிராக்டர்",
  Lorry: "லாரி",
  Owned: "சொந்தம்",
  Hired: "வாடகை",
  Enquiry: "விசாரணை",
  Booked: "முன்பதிவு",
  Completed: "முடிந்தது",
  Cancelled: "ரத்து",
  Drawer: "கல்லா",
  "Driver cash": "ஓட்டுநரிடம் பணம்",
  "Customer due": "வாடிக்கையாளர் நிலுவை",
  "Supplier due": "வழங்குநர் நிலுவை",
  "Unpaid wage": "கூலி நிலுவை",
  "Godown stock": "கிடங்கு இருப்பு",
  unit: "யூனிட்",
  "cu ft": "கன அடி",
  bag: "மூட்டை",
  hour: "மணி",
  Tamil: "தமிழ்",
  English: "ஆங்கிலம்",
  trip: "பயணம்",
  piece: "எண்ணிக்கை",
  Maintenance: "பராமரிப்பு",
  "Outside transport": "வெளி வாகனம்",
  "Outside driver": "வெளி ஓட்டுநர்",
  "Add new supplier": "புதிய வழங்குநரைச் சேர்",
};
// "Cement · 12 bag", for one item of a bill.
export const itemText = (x, ta) =>
  [
    isOldBalance(x) ? (ta ? "பழைய நிலுவை" : "Old balance") : x.material,
    x.quantity != null &&
      (x.quantity / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 }) +
        " " +
        ((ta && optionsTa[x.unit]) || x.unit),
  ].filter(Boolean).join(" · ");
// Turns a saved entry back into form values, without the name that was not recognised.
export function refill(type, p) {
  const values = {};
  for (const { key, kind } of forms[type][1])
    if (p[key] != null && !["driver", "subject", "supplier", "reserve"].includes(key))
      values[key] =
        kind === "money" ? p[key] / 100 : kind === "quantity" ? p[key] / 1000 : p[key];
  return values;
}
export function choices(source, data, a, p = {}, ta = false) {
  if (Array.isArray(source)) return source.map((v) => [v, v]);
  const vals = (t) => Object.values(data[t] || {});
  const people = (rows) => rows.map((x) => [x.id, personName(data, x.id, ta)]);
  const drivers = () => people(vals("members").filter((x) => x.role === "driver" && x.active));
  const named = {
    members: () => people(vals("members")),
    staffDrivers: drivers,
    drivers: () => [...drivers(), [outside, "Outside driver"]],
    custody: () => people(vals("funds").filter((x) => x.id !== "drawer" && x.balance > 0)),
    devices: () =>
      vals("devices").map((x) => [
        x.id,
        deviceName(data, x.id, ta) + " · " + personName(data, x.uid, ta),
      ]),
    suppliers: () => [
      ...vals("suppliers").map((x) => [x.id, x.id]),
      ...(a.role === "owner" ? [[added, "Add new supplier"]] : []),
    ],
    openReviews: () =>
      vals("reviews")
        .filter((x) => x.status === "open")
        .map((x) => [
          x.id,
          [
            forms[x.type]?.[0][ta ? 1 : 0] || x.type,
            x.day,
            withNames(data, x.p?.subject || x.p?.driver || x.p?.customer || "", ta),
            x.id.slice(-4),
          ].filter(Boolean).join(" · "),
        ]),
  };
  const customer = (x) => data.customers[x.customer]?.name || x.customer,
    amount = (v) => "₹" + (v / 100).toLocaleString("en-IN"),
    newest = (rows) => rows.sort((x, y) => y.day.localeCompare(x.day));
  const bills = () => newest(billsOf(data).filter((b) => !b.cancelled));
  named.bills = () =>
    bills().map((b) => [b.id, [b.bill, customer(b), amount(b.total), b.day].join(" · ")]);
  named.customerBills = () =>
    bills()
      .filter((b) => !p.customer || b.customer === p.customer)
      .map((b) => [
        b.id,
        [
          b.bill, customer(b), b.lines.map((l) => l.material).join(", "), b.site,
          (ta ? "நிலுவை " : "Balance ") + amount(b.due),
        ].join(" · "),
      ]);
  const receipts = (rows, value, note = (r) => r.day) =>
    newest(rows).map((r) => [
      r.id,
      [r.book + "-" + r.serial, customer(r), amount(r[value]), note(r)].join(" · "),
    ]);
  named.reversible = () =>
    receipts(vals("receipts").filter((x) => !x.reversed && !x.refunded), "amount");
  // Money for a bill that still waits cannot be given back yet.
  named.advances = () =>
    receipts(
      vals("receipts").filter((x) => x.verified && x.available > 0 && !waitingFor(data, x)),
      "available",
    );
  named.keptMoney = () =>
    receipts(vals("receipts").filter((x) => x.held && !x.reversed && x.available > 0), "available");
  named.unverifiedBills = () =>
    bills().filter((x) => deliveryFor(data, x) !== "clear").map((l) => [
      l.id,
      [l.bill, customer(l), amount(l.due), l.day].join(" · "),
    ]);
  if (named[source]) return named[source]();
  const map = {
    myBooks: () =>
      vals("books").filter(
        (x) =>
          x.collector === a.uid &&
          (!x.issuingDevice || x.issuingDevice === a.device) &&
          x.last < x.end,
      ),
    myCredit: () =>
      vals("reservations").filter(
        (x) =>
          x.remaining > 0 &&
          x.device === a.device &&
          (!p.customer || x.customer === p.customer),
      ),
    myStock: () =>
      vals("stockHolds").filter(
        (x) =>
          x.remaining > 0 &&
          x.device === a.device &&
          (!p.material || x.material === p.material),
      ),
    openLoads: () => vals("loads").filter((x) => x.due > 0),
    outTrips: () => vals("trips").filter((x) => x.status === "Dispatched"),
    failedMessages: () => vals("messages").filter((x) => x.status === "failed"),
    jcbs: () => vals("vehicles").filter((x) => x.kind === "JCB"),
  };
  if (["loads", "openLoads", "sentLoads"].includes(source)) {
    const loads =
      source === "openLoads"
        ? map.openLoads()
        : source === "sentLoads"
          ? vals("loads").filter(
              (x) => x.material === p.material && (x.dispatched || 0) > (x.returned || 0),
            )
          : vals("loads").filter((x) => !x.cancelled);
    return loads
      .filter(x => !p.customer || x.customer === p.customer)
      .map(x => [x.id, [x.bill, data.customers[x.customer]?.name || x.customer,
        x.material, x.site, x.id.slice(-6),
        source === "loads" && say(deliveryStop(deliveryFor(data, x)), ta),
      ].filter(Boolean).join(" · ")]);
  }
  return (map[source] ? map[source]() : vals(source)).map((x) => [
    x.id,
    x.ref || x.name || (x.book ? x.book + "-" + x.serial : x.id),
  ]);
}

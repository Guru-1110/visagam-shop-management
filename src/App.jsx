import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BellRing,
  BookOpen,
  Boxes,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  ClipboardCheck,
  ClipboardList,
  Coins,
  Download,
  FileText,
  HandCoins,
  HardHat,
  House,
  IndianRupee,
  Layers3,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { businessDay, collectedOn, isOldBalance, roles, salesOn, unusedSlips } from "../functions/ledger.js";
import {
  snapshot,
  subscribe,
  init,
  live,
  login,
  logout,
  sync,
  changeAccess,
  exportQueue,
  referEntry,
  firebaseClient,
  freeShared,
  freshSample,
  hasSms,
  practiceEvidence,
  refreshPractice,
  sharedSite,
  showAs,
} from "./store.js";
import {
  billOf,
  billsOf,
  billStatus,
  daysNotClosed,
  unverified,
  waitingBills,
} from "./bills.js";
import { forms, optionsTa, refill } from "./forms.js";
import { nameReasons, say, sayError } from "./messages.js";
import { plainValidity } from "./validity.js";
import { dateLabel, deviceName, personName, roleName, withNames } from "./names.js";
import { Badge, Entry, Modal, rupees } from "./Entry.jsx";
import { PrintBill, PrintReceipt, PrintSlip, PrintStatement, SavedPanel } from "./Paper.jsx";
import { ExportLists, ImportCustomers } from "./Lists.jsx";
import { Reconcile, OpeningImport } from "./Reconcile.jsx";
import { Approval, CreditToday, ToVerify, UnverifiedList } from "./Approval.jsx";
import { Dues, Message, maySend } from "./Dues.jsx";
import { openedBefore } from "./reminders.js";
import "./style.css";
const pages = [
  ["overview", "Overview", "மேலோட்டம்", LayoutDashboard],
  ["sales", "Sales & bills", "விற்பனை", FileText],
  ["collections", "Collections", "வசூல்", HandCoins],
  ["dues", "Dues", "நிலுவைகள்", BellRing],
  ["close", "Daily close", "நாள் முடிவு", ClipboardCheck],
  ["dispatch", "Dispatch & stock", "சரக்கு மற்றும் இருப்பு", Truck],
  ["wages", "Work & wages", "வேலை மற்றும் கூலி", HardHat],
  ["vehicles", "Vehicles & hire", "வாகனம் மற்றும் வாடகை", CalendarDays],
  ["setup", "Shop settings", "கடை அமைப்புகள்", Settings2],
];
const menus = {
  sales: [
    "sale",
    "customer",
    "promise",
    "reserveCredit",
    "releaseCredit",
    "writeoff",
    "cancelBill",
  ],
  collections: [
    "receipt",
    "assignCollector",
    "handover",
    "payout",
    "refund",
    "useAdvance",
    "allowDelivery",
    "reverseReceipt",
    "book",
    "markBook",
    "voidSlip",
    "messageRetry",
  ],
  dues: ["receipt", "promise", "customer", "writeoff"],
  close: ["count", "submitDevice", "close", "correct"],
  dispatch: [
    "trip",
    "deliver",
    "material",
    "reserveStock",
    "releaseStock",
    "adjust",
    "returnStock",
    "discrepancy",
  ],
  wages: ["wage", "payout", "worker", "jcb"],
  vehicles: ["hire", "vehicle", "vehicleCost", "jcb"],
  setup: [
    "opening",
    "policy",
    "customer",
    "worker",
    "material",
    "vehicle",
    "book",
  ],
};
const groupTables = {
  sales: ["loads", "approvals", "customers", "reservations"],
  collections: ["receipts", "unverified", "funds", "payouts", "books", "messages"],
  close: ["days", "reviews", "devices"],
  dispatch: ["trips", "stock", "suppliers", "stockHolds"],
  wages: ["workers", "wages", "payouts", "jobs"],
  vehicles: ["vehicles", "hires", "jobs", "costs"],
  setup: ["events", "members", "devices", "queue"],
};
const tableNames = {
  loads: ["Bills", "பில்கள்"],
  approvals: ["Owner approval", "உரிமையாளர் ஒப்புதல்"],
  unverified: ["Not verified", "சரிபார்க்காதவை"],
  customers: ["Customers", "வாடிக்கையாளர்கள்"],
  reservations: ["Credit reservations", "கடன் ஒதுக்கீடு"],
  receipts: ["Receipts", "ரசீதுகள்"],
  funds: ["Cash custody", "கையிருப்புப் பணம்"],
  payouts: ["Payouts", "செலவுகள்"],
  books: ["Slip books", "ரசீது புத்தகங்கள்"],
  messages: ["SMS receipts", "SMS ரசீதுகள்"],
  days: ["Day closes", "நாள் முடிவுகள்"],
  reviews: ["Review list", "ஆய்வுப் பட்டியல்"],
  devices: ["Devices", "சாதனங்கள்"],
  trips: ["Trips", "பயணங்கள்"],
  stock: ["Godown stock", "கிடங்கு இருப்பு"],
  suppliers: ["Supplier dues", "வழங்குநர் நிலுவை"],
  stockHolds: ["Stock reservations", "சரக்கு ஒதுக்கீடு"],
  workers: ["Workers", "பணியாளர்கள்"],
  wages: ["Earnings", "கூலி"],
  jobs: ["JCB work", "JCB வேலை"],
  vehicles: ["Fleet", "வாகனங்கள்"],
  hires: ["Hire bookings", "வாடகை பதிவுகள்"],
  costs: ["Vehicle costs", "வாகன செலவுகள்"],
  events: ["Audit log", "செயல் பதிவு"],
  members: ["Staff", "ஊழியர்கள்"],
  queue: ["Device queue", "சாதன பதிவுகள்"],
};
const statusTa = { posted: "சேமிக்கப்பட்டது", review: "ஆய்வில்", waiting: "காத்திருக்கிறது", open: "திறந்துள்ளது", resolved: "தீர்ந்தது" };
plainValidity();
// The sign-in page comes before anyone has chosen a language, so it shows both.
const both = (error) => sayError(error, false) + " · " + sayError(error, true);
function Brand() {
  return (
    <img
      className="shop-logo"
      src="/visagam-logo.png"
      alt="Visagam Building Materials"
    />
  );
}
function Login({ s }) {
  const [email, E] = useState(""),
    [pass, P] = useState(""),
    [err, F] = useState("");
  return (
    <main className="login">
      <Brand />
      <h1>Shop sign in · உள்நுழைவு</h1>
      {s.session ? (
        <>
          <p>
            {s.lastError
              ? "Not signed in to the shop yet · இன்னும் கடையில் உள்நுழையவில்லை"
              : "Connecting to the shop… · கடையுடன் இணைக்கிறது…"}
          </p>
          <code>
            User ID · {s.session.uid}
            <br />
            Device ID · {s.session.device}
          </code>
          {s.lastError && <p role="alert">{both(s.lastError)}</p>}
          <button className="button primary" onClick={sync}>
            Check access · மீண்டும் பார்
          </button>{" "}
          <button className="button secondary" onClick={logout}>
            Sign out · வெளியேறு
          </button>
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await login(email, pass);
            } catch (e) {
              F(
                navigator.onLine
                  ? both(e)
                  : "No signal. Connect to the internet to sign in. · இணைப்பு இல்லை. உள்நுழைய இணையத்துடன் இணைக்கவும்.",
              );
            }
          }}
        >
          <label>
            Email · மின்னஞ்சல்
            <input
              type="email"
              required
              value={email}
              onChange={(e) => E(e.target.value)}
            />
          </label>
          <label>
            Password · கடவுச்சொல்
            <input
              type="password"
              required
              value={pass}
              onChange={(e) => P(e.target.value)}
            />
          </label>
          <button className="button primary">Sign in · உள்நுழை</button>
          {err && <p role="alert">{err}</p>}
        </form>
      )}
      <button className="text-btn" onClick={() => location.replace("/?mode=demo#practice")}>
        Try with sample data · பயிற்சி
      </button>
    </main>
  );
}
const sum = (rows, field) => rows.reduce((a, x) => a + (x[field] || 0), 0);
function Card({ label, value, detail, icon: Icon, tint }) {
  return (
    <div className="metric">
      <div className="metric-head">
        <span>{label}</span>
        <i className={"metric-icon " + tint}>
          <Icon size={18} />
        </i>
      </div>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}
function Dashboard({ data, ta, t, go, act, actor }) {
  const today = businessDay(),
    loads = Object.values(data.loads),
    receipts = Object.values(data.receipts).filter((x) => x.verified),
    trips = Object.values(data.trips);
  const [period, setPeriod] = useState(7);
  const days = Array.from({ length: period }, (_, i) =>
    businessDay(new Date(Date.now() - (period - 1 - i) * 86400000)),
  );
  const trend = days.map((day) => ({
    day,
    sale: salesOn(data, day),
    paid: collectedOn(data, day),
  }));
  const max = Math.max(100, ...trend.flatMap((x) => [x.sale, x.paid]));
  const todays = loads.filter((x) => x.day === today && !x.cancelled && !isOldBalance(x)),
    col = receipts.filter((x) => x.day === today && !x.reversed),
    dispatch = trips.filter((x) => x.day === today);
  return (
    <>
      {actor.role === "owner" && live && (
        !Object.keys(data.stock).length ?
          <div className="notice"><span>{t("Add your first material and selling price to start billing.", "முதல் பொருளையும் விலையையும் சேர்க்கவும்.")}</span>
            <button onClick={() => act("material")}>{t("Add material", "பொருள் சேர்க்க")}</button></div>
          : !Object.values(data.books).some(b => b.collector === actor.uid && b.last < b.end && (!b.issuingDevice || b.issuingDevice === actor.device)) &&
          <div className="notice"><span>{t("Set the receipt numbers for this counter before collecting cash.", "ரொக்க வசூலுக்கு ரசீது எண்களை அமைக்கவும்.")}</span>
            <button onClick={() => act("book")}>{t("Set up receipt book", "ரசீது புத்தகம்")}</button></div>
      )}
      {roles.sale.includes(actor.role) && !live && (
        <details className="practice-guide">
          <summary>{t("Try a sale with sample data", "மாதிரி விற்பனை பயிற்சி")}</summary>
          <ol>
            <li>{t("Open New bill. Enter Demo Kumar and a delivery site.", "புதிய பில்லில் பெயர் மற்றும் இடத்தை உள்ளிடவும்.")}</li>
            <li>{t("Choose Cement and enter 2 bags. Check the total of ₹780.", "சிமெண்ட் 2 மூட்டை தேர்வு செய்து ₹780 சரிபார்க்கவும்.")}</li>
            <li>{t("Select Add item to put Red bricks on the same bill. Both items get one bill number.", "அதே பில்லில் செங்கல் சேர்க்க, “பொருள் சேர்” என்பதைத் தேர்ந்தெடுக்கவும். இரண்டுக்கும் ஒரே பில் எண்.")}</li>
            <li>{t("Choose Paid in full · Cash, then Save entry. Open the bill below to print it.", "முழு ரொக்கப் பணம் தேர்வு செய்து சேமிக்கவும். கீழே பில்லைத் திறந்து அச்சிடவும்.")}</li>
            <li>{t("Choose Cashier above and save another bill with Pay later. Then choose Owner to see it in Credit given today.", "மேலே காசாளரைத் தேர்ந்தெடுத்து, “பிறகு செலுத்துவார்” மூலம் இன்னொரு பில்லைச் சேமிக்கவும். பிறகு உரிமையாளரைத் தேர்ந்தெடுத்து, “இன்று கொடுத்த கடன்” பட்டியலில் பார்க்கவும்.")}</li>
          </ol>
        </details>
      )}
      <section className="metrics">
        <Card
          label={t("Sales today", "இன்றைய விற்பனை")}
          value={rupees(salesOn(data, today))}
          detail={todays.length + " " + t("billed loads", "பில் செய்த லோடுகள்")}
          icon={FileText}
          tint="peach"
        />
        <Card
          label={t("Collected today", "இன்றைய வசூல்")}
          value={rupees(collectedOn(data, today))}
          detail={
            col.length + " " + t("verified receipts", "உறுதி செய்த ரசீதுகள்")
          }
          icon={Wallet}
          tint="sage"
        />
        <Card
          label={t("Customer dues", "வாடிக்கையாளர் நிலுவை")}
          value={rupees(sum(loads, "due"))}
          detail={
            new Set(loads.filter((x) => x.due > 0).map((x) => x.customer))
              .size +
            " " +
            t("accounts with dues", "நிலுவைக் கணக்குகள்")
          }
          icon={BookOpen}
          tint="amber"
        />
        <Card
          label={t("Loads today", "இன்றைய லோடுகள்")}
          value={dispatch.length.toString().padStart(2, "0")}
          detail={
            dispatch.filter((x) => x.status === "Delivered").length +
            " " +
            t("delivered", "விநியோகிக்கப்பட்டது")
          }
          icon={Truck}
          tint="blue"
        />
      </section>
      <div className="dashboard-middle">
        <section className="quick">
          <div className="quick-head">
            <h2>{t("Quick entries", "விரைவுப் பதிவு")}</h2>
          </div>
          {[
            ["receipt", HandCoins, t("Record payment", "பணம் பதிவு")],
            ["trip", Truck, t("Dispatch load", "லோடு அனுப்பு")],
            ["payout", Wallet, t("Record payout", "செலவு பதிவு")],
          ]
            .filter(
              ([a]) =>
                roles[a].includes(actor.role) &&
                (a !== "trip" ||
                  !live ||
                  (data.settings.shop?.stage &&
                    data.settings.shop.stage !== "1a")),
            )
            .map(([id, Icon, label]) => (
              <button key={id} onClick={() => act(id)}>
                <span>
                  <Icon size={18} />
                  {label}
                </span>
                <ArrowUpRight size={16} />
              </button>
            ))}
        </section>
      </div>
      {roles.verify.includes(actor.role) && (
        <ToVerify {...{ data, actor, t, ta, act }} onAll={() => go("collections", "unverified")} />
      )}
      {actor.role === "owner" && <CreditToday {...{ data, t, ta, act }} />}
      <section className="panel table-panel">
        <div className="panel-heading">
          <div>
            <h2>{t("Recent bills", "சமீபத்திய பில்கள்")}</h2>
          </div>
          {actor.role !== "driver" && (
            <button className="text-btn" onClick={() => go("sales")}>
              {t("View all bills", "அனைத்து பில்கள்")} <ArrowRight size={15} />
            </button>
          )}
        </div>
        <Register
          table="loads"
          rows={billsOf(data)
            .reverse()
            .sort((a, b) => b.day.localeCompare(a.day))
            .slice(0, 5)}
          data={data}
          t={t}
          ta={ta}
          act={act}
        />
      </section>
      <details className="chart-disclosure">
        <summary>
          {t("Sales & collections chart", "விற்பனை மற்றும் வசூல் வரைபடம்")}
        </summary>{" "}
        <section className="panel chart-panel">
          <div className="panel-heading">
            <div>
              <h2>{t("Sales & collections", "விற்பனை மற்றும் வசூல்")}</h2>
            </div>
            <select
              aria-label={t("Chart period", "வரைபடக் காலம்")}
              className="period"
              value={period}
              onChange={(e) => setPeriod(Number(e.target.value))}
            >
              <option value={7}>{t("Last 7 days", "கடந்த 7 நாட்கள்")}</option>
              <option value={14}>{t("Last 14 days", "கடந்த 14 நாட்கள்")}</option>
            </select>
          </div>
          <div className="legend">
            <span>
              <i className="orange-dot" />
              {t("Sales", "விற்பனை")}
            </span>
            <span>
              <i className="dark-dot" />
              {t("Collections", "வசூல்")}
            </span>
          </div>
          <div className="plot">
            <div className="axis">
              {[1, 0.5, 0].map((x) => (
                <small key={x}>
                  {rupees(Math.round((x * max) / 100) * 100)}
                </small>
              ))}
            </div>
            <div className="bar-area">
              {trend.map((v, i) => (
                <div
                  className="bar-group"
                  key={v.day}
                  title={
                    dateLabel(v.day, ta) +
                    ": " +
                    rupees(v.sale) +
                    " / " +
                    rupees(v.paid)
                  }
                >
                  <div className="bars">
                    <div style={{ height: (Math.max(0, v.sale) / max) * 100 + "%" }} />
                    <div style={{ height: (Math.max(0, v.paid) / max) * 100 + "%" }} />
                  </div>
                  <small>
                    {period === 7
                      ? dateLabel(v.day, ta, { weekday: "short" })
                      : i % 2 === 0
                        ? dateLabel(v.day, ta, { day: "numeric" })
                        : ""}
                  </small>
                </div>
              ))}
            </div>
          </div>
        </section>
      </details>
    </>
  );
}
function columns(table, data, ta) {
  const M = rupees,
    Q = (x) => (x || 0) / 1000,
    D = (x) => dateLabel(x, ta),
    key = (r) => r.id,
    P = (id) => personName(data, id, ta),
    V = (id) => deviceName(data, id, ta),
    yes = (on) => (on ? (ta ? "ஆம்" : "Yes") : ta ? "இல்லை" : "No"),
    entry = (type) => forms[type]?.[0][ta ? 1 : 0] || type;
  const fields = {
    loads: [
      [
        "Bill / load",
        "பில் / லோடு",
        (r) =>
          r.bill +
          " · " +
          (r.lines.length > 1 ? r.lines.length + (ta ? " பொருட்கள்" : " items") : r.id),
      ],
      [
        "Customer",
        "வாடிக்கையாளர்",
        (r) => data.customers[r.customer]?.name || r.customer,
      ],
      ["Material", "பொருள்", (r) => r.lines.map((x) => <div key={x.id}>{x.material}</div>)],
      ["Amount", "தொகை", (r) => M(r.total)],
      ["Balance", "நிலுவை", (r) => M(r.due)],
      [
        "Status",
        "நிலை",
        (r) => (
          <Badge ta={ta} value={billStatus(data, r)} />
        ),
      ],
    ],
    approvals: [
      ["Customer", "வாடிக்கையாளர்", (r) => data.customers[r.customer]?.name || r.customer],
      ["Bill total", "பில் மொத்தம்", (r) => M(r.total)],
      ["To pay later", "பிறகு செலுத்த", (r) => M(r.amount ?? r.unpaid)],
      ["Due date", "கெடு தேதி", (r) => D(r.dueDate)],
      ["Asked by", "கேட்டவர்", (r) => P(r.uid)],
      ["Status", "நிலை", (r) => <Badge ta={ta} value={r.status[0].toUpperCase() + r.status.slice(1)} />],
    ],
    customers: [
      ["Customer", "வாடிக்கையாளர்", (r) => r.name || r.id],
      ["Limit", "கடன் வரம்பு", (r) => M(r.limit)],
      [
        "Outstanding",
        "நிலுவை",
        (r) =>
          M(
            sum(
              Object.values(data.loads).filter((x) => x.customer === r.id),
              "due",
            ),
          ),
      ],
      [
        "Overdue",
        "கெடு தாண்டியது",
        (r) =>
          M(
            sum(
              Object.values(data.loads).filter(
                (x) => x.customer === r.id && x.dueDate < businessDay(),
              ),
              "due",
            ),
          ),
      ],
      ["Promised", "வாக்குறுதி", (r) => D(r.promise)],
    ],
    receipts: [
      ["Receipt", "ரசீது", (r) => r.book + "-" + r.serial],
      [
        "Customer",
        "வாடிக்கையாளர்",
        (r) => data.customers[r.customer]?.name || r.customer,
      ],
      ["Received", "வரவு", (r) => M(r.amount)],
      ["Unapplied", "ஒதுக்காத வரவு", (r) => M(r.available)],
      ["Collector", "வசூலித்தவர்", (r) => P(r.collector)],
      ["Method", "முறை", (r) => r.mode],
      [
        "Status",
        "நிலை",
        (r) => (
          <Badge
            value={r.notReceived ? "Not received" : r.reversed ? "Reversed" : r.verified ? "Verified" : "Not verified"}
            ta={ta}
          />
        ),
      ],
    ],
    funds: [
      ["Cash held by", "பணம் வைத்திருப்பவர்", (r) => P(r.id)],
      ["Balance", "இருப்பு", (r) => M(r.balance)],
    ],
    trips: [
      ["Dispatch slip", "சீட்டு", (r) => r.ref],
      [
        "Vehicle / driver",
        "வாகனம் / ஓட்டுநர்",
        (r) =>
          r.vehicle +
          " · " +
          (r.outsideDriver
            ? r.outsideDriver + (ta ? " (வெளி)" : " (outside)")
            : P(r.driver)),
      ],
      ["Route", "வழி", (r) => (ta ? optionsTa[r.route] : r.route)],
      [
        "Customer / site",
        "வாடிக்கையாளர் / இடம்",
        (r) =>
          data.loads[r.load]
            ? [
                data.customers[data.loads[r.load].customer]?.name ||
                  data.loads[r.load].customer,
                data.loads[r.load].site,
              ].join(" · ")
            : r.supplier,
      ],
      [
        "Material",
        "பொருள்",
        (r) =>
          r.material +
          " · " +
          Q(r.quantity) +
          " " +
          (data.stock[r.material]?.unit || ""),
      ],
      [
        "Bill due",
        "பில் நிலுவை",
        (r) => (data.loads[r.load] ? M(billOf(data, data.loads[r.load]).due) : "—"),
      ],
      ["Status", "நிலை", (r) => <Badge value={r.status} ta={ta} />],
    ],
    stock: [
      ["Material", "பொருள்", key],
      ["On hand", "இருப்பு", (r) => Q(r.quantity) + " " + r.unit],
      [
        "Reserved",
        "ஒதுக்கீடு",
        (r) =>
          Q(
            sum(
              Object.values(data.stockHolds).filter((x) => x.material === r.id),
              "remaining",
            ),
          ),
      ],
      ["Status", "நிலை", (r) => (r.blocked ? "Review" : "Available")],
    ],
    vehicles: [
      ["Vehicle", "வாகனம்", key],
      ["Type", "வகை", (r) => r.kind],
      ["Ownership", "உரிமை", (r) => r.ownership],
      [
        "Trips today",
        "இன்றைய பயணம்",
        (r) =>
          Object.values(data.trips).filter(
            (x) => x.vehicle === r.id && x.day === businessDay(),
          ).length,
      ],
      ["Idle days (30d)", "வேலை இல்லா நாட்கள்", (r) => idleDays(data, r.id)],
      [
        "Net recorded hire / JCB",
        "வாடகை / JCB நிகரம்",
        (r) =>
          M(
            sum(
              Object.values(data.hires).filter(
                (x) => x.vehicle === r.id && x.status === "Completed",
              ),
              "amount",
            ) +
              sum(
                Object.values(data.jobs).filter(
                  (x) => x.vehicle === r.id && !x.cancelled,
                ),
                "amount",
              ) -
              sum(
                Object.values(data.costs).filter((x) => x.vehicle === r.id),
                "amount",
              ),
          ),
      ],
    ],
    workers: [
      ["Worker", "பணியாளர்", key],
      ["Basis", "முறை", (r) => r.basis],
      ["Rate", "கூலி", (r) => M(r.rate)],
      ["Balance owed", "கூலி நிலுவை", (r) => M(r.due)],
    ],
    books: [
      ["Book", "புத்தகம்", key],
      ["Collector", "வசூலிப்பவர்", (r) => P(r.collector)],
      ["Range", "வரம்பு", (r) => r.start + "–" + r.end],
      ["Last used", "கடைசி ரசீது", (r) => r.last],
      [
        "Missing",
        "விடுபட்டது",
        (r) => unusedSlips(r).join(", ") || "—",
      ],
    ],
    days: [
      ["Business date", "தேதி", key],
      ["Status", "நிலை", (r) => <Badge ta={ta} value={r.status[0].toUpperCase() + r.status.slice(1)} />],
      ["Counted", "எண்ணிய பணம்", (r) => (r.counted == null ? "—" : M(r.counted))],
      [
        "Variance",
        "வேறுபாடு",
        (r) => (r.variance == null ? "—" : M(r.variance)),
      ],
      ["Reason", "காரணம்", (r) => r.reason || "—"],
    ],
    events: [
      ["Entry", "பதிவு", (r) => entry(r.type)],
      ["Date", "தேதி", (r) => D(r.day)],
      ["By", "பதிவாளர்", (r) => P(r.uid)],
      ["Status", "நிலை", (r) => (ta && statusTa[r.status]) || r.status],
    ],
    members: [
      ["Name", "பெயர்", (r) => P(r.id)],
      ["Role", "பொறுப்பு", (r) => roleName(r.role, ta)],
      ["Active", "செயலில்", (r) => yes(r.active)],
    ],
    devices: [
      ["Device", "சாதனம்", (r) => V(r.id)],
      ["Used by", "பயன்படுத்துபவர்", (r) => P(r.uid)],
      ["Active", "செயலில்", (r) => yes(r.active)],
      ["Day finished", "முடித்த நாள்", (r) => D(r.submitted)],
    ],
    reviews: [
      ["Entry", "பதிவு", (r) => entry(r.type)],
      ["Date", "தேதி", (r) => D(r.day)],
      ["By", "பதிவாளர்", (r) => P(r.uid)],
      ["Reason", "காரணம்", (r) => say(r.reason, ta) || "—"],
      ["Status", "நிலை", (r) => (ta && statusTa[r.status]) || r.status],
    ],
  };
  const basic = {
    wages: ["worker", "ref", "day", "amount"],
    jobs: ["vehicle", "customer", "working", "travelFee", "amount"],
    hires: [
      "id",
      "vehicle",
      "customer",
      "start",
      "end",
      "status",
      "followUp",
      "amount",
    ],
    costs: ["vehicle", "kind", "day", "amount"],
    payouts: ["subject", "kind", "day", "amount"],
    reservations: ["id", "customer", "device", "day", "remaining"],
    stockHolds: ["id", "material", "device", "remaining"],
    suppliers: ["id", "due"],
    messages: ["receipt", "amount", "status", "attempts"],
    queue: ["type", "day", "state", "error"],
  };
  return (
    fields[table] ||
    (basic[table] || ["id"]).map((k) => [
      k === "id" ? "Reference" : k.charAt(0).toUpperCase() + k.slice(1),
      {
        id: "குறிப்பு",
        vehicle: "வாகனம்",
        customer: "வாடிக்கையாளர்",
        worker: "பணியாளர்",
        amount: "தொகை",
        status: "நிலை",
        day: "தேதி",
        due: "நிலுவை",
        remaining: "மீதம்",
        material: "பொருள்",
        type: "வகை",
        reason: "காரணம்",
        subject: "பெறுநர்",
        device: "சாதனம்",
      }[k] || k,
      (r) =>
        ["amount", "due", "travelFee"].includes(k) ||
        (k === "remaining" && table === "reservations")
          ? M(r[k])
          : k === "remaining" && table === "stockHolds"
            ? Q(r[k])
            : k === "customer"
              ? data.customers[r[k]]?.name || r[k]
              : k === "device"
                ? V(r[k])
                : String(r[k] ?? "—"),
    ])
  );
}
// Everything in a row that a search can find, with the items of a bill.
const texts = (value) =>
  Array.isArray(value)
    ? value.flatMap(texts)
    : value && typeof value === "object" && value.material
      ? Object.values(value)
      : [value];
function idleDays(data, vehicle) {
  let idle = 0;
  for (let n = 0; n < 30; n++) {
    const day = businessDay(new Date(Date.now() - n * 86400000));
    if (
      !Object.values(data.trips).some(
        (x) => x.vehicle === vehicle && x.day === day,
      ) &&
      !Object.values(data.jobs).some(
        (x) => x.vehicle === vehicle && x.day === day && !x.cancelled,
      ) &&
      !Object.values(data.hires).some(
        (x) =>
          x.vehicle === vehicle &&
          ["Booked", "Completed"].includes(x.status) &&
          x.start <= day &&
          x.end >= day,
      )
    )
      idle++;
  }
  return idle;
}
function Register({ table, rows, data, t, ta, act, canRename }) {
  const cols = columns(table, data, ta);
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {cols.map(([en, tm]) => (
              <th key={en}>{ta ? tm : en}</th>
            ))}
            <th aria-label={ta ? "விவரம்" : "Details"} />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              {cols.map(([en, , render], i) => (
                <td key={en} className={i === 0 ? "row-key" : ""}>
                  {render(r)}
                </td>
              ))}
              <td>
                {canRename && table === "customers" && (
                  <button
                    className="rename-button"
                    onClick={() =>
                      act("renameCustomer", {
                        initial: {
                          customer: r.id,
                          displayName: r.name || r.id,
                        },
                      })
                    }
                  >
                    {t("Edit name", "பெயரை மாற்று")}
                  </button>
                )}
                <button
                  className="row-detail"
                  aria-label={t("View details", "விவரம்") + " " + r.id}
                  onClick={() =>
                    act(
                      table === "loads"
                        ? "print"
                        : table === "approvals"
                          ? "approval"
                          : ["customers", "receipts"].includes(table)
                            ? "statement"
                            : "detail",
                      { row: r, table },
                    )
                  }
                >
                  <ChevronRight size={16} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <div className="empty">
          <ClipboardList size={23} />
          {t("No matching records", "பதிவுகள் இல்லை")}
        </div>
      )}
    </div>
  );
}
function Access({ onClose, t, ta, data }) {
  const [error, E] = useState(""),
    [kind, K] = useState("member"),
    [id, I] = useState(""),
    [busy, B] = useState(false);
  const staff = kind === "member",
    saved = data[staff ? "members" : "devices"][id],
    isOwner = staff && saved?.role === "owner";
  return (
    <Modal
      title={t("Staff and device access", "ஊழியர் அனுமதி")}
      onClose={onClose}
    >
      <form
        className="access-form"
        key={kind + id}
        onSubmit={async (ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.target);
          B(true);
          try {
            await changeAccess({
              kind,
              id,
              uid: saved?.uid,
              ...Object.fromEntries(fd),
              active: isOwner || fd.get("active") === "on",
            });
            onClose();
          } catch (e) {
            E(sayError(e, ta));
            B(false);
          }
        }}
      >
        <label>
          {t("Set up", "அமைக்க")}
          <select
            value={kind}
            onChange={(e) => {
              K(e.target.value);
              I("");
            }}
          >
            <option value="member">{t("Staff member", "ஊழியர்")}</option>
            <option value="device">{t("Phone or computer", "போன் அல்லது கணினி")}</option>
          </select>
        </label>
        <label>
          {staff ? t("Who", "யார்") : t("Which one", "எது")}
          <select value={id} onChange={(e) => I(e.target.value)}>
            <option value="">
              {staff
                ? t("New staff member", "புதிய ஊழியர்")
                : t("New phone or computer", "புதிய போன் அல்லது கணினி")}
            </option>
            {Object.keys(data[staff ? "members" : "devices"]).map((x) => (
              <option key={x} value={x}>
                {staff
                  ? personName(data, x, ta)
                  : deviceName(data, x, ta) + " · " + personName(data, data.devices[x].uid, ta)}
              </option>
            ))}
          </select>
        </label>
        {!saved && (
          <label>
            {staff
              ? t("User ID from their sign-in screen", "அவர்களின் உள்நுழைவுத் திரையில் உள்ள User ID")
              : t("Device ID from its sign-in screen", "அதன் உள்நுழைவுத் திரையில் உள்ள Device ID")}
            <input name="id" required maxLength={120} />
          </label>
        )}
        <label>
          {t("Name", "பெயர்")}
          <input name="name" required maxLength={60} defaultValue={saved?.name || ""} />
        </label>
        {!staff && !saved && (
          <label>
            {t("Used by", "பயன்படுத்துபவர்")}
            <select name="uid" required>
              {Object.values(data.members)
                .filter((x) => x.active)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {personName(data, x.id, ta)}
                  </option>
                ))}
            </select>
          </label>
        )}
        {staff && !isOwner && (
          <label>
            {t("Role", "பொறுப்பு")}
            <select name="role" defaultValue={saved?.role || "cashier"}>
              {["cashier", "driver", "deputy"].map((x) => (
                <option key={x} value={x}>
                  {roleName(x, ta)}
                </option>
              ))}
            </select>
          </label>
        )}
        {!isOwner && (
          <label>
            <input name="active" type="checkbox" defaultChecked={saved?.active ?? true} />{" "}
            {t("Active", "செயலில்")}
          </label>
        )}
        <button disabled={busy} className="button primary">
          {t("Save access", "அனுமதியைச் சேமி")}
        </button>
        <p role="alert">{error}</p>
      </form>
    </Modal>
  );
}
function DemoBar({ role, t, ta, onRole }) {
  return (
    <div className="demo-bar">
      <b>{t("Demo · sample data only", "மாதிரி · பயிற்சி தரவு மட்டும்")}</b>
      <div className="demo-roles" role="group" aria-label={t("Use the app as", "எந்தப் பொறுப்பில் பார்க்க")}>
        {["owner", "cashier", "driver"].map((x) => (
          <button key={x} aria-pressed={role === x} onClick={() => onRole(x)}>
            {roleName(x, ta)}
          </button>
        ))}
      </div>
      <button
        className="demo-reset"
        onClick={() => {
          if (
            confirm(
              t(
                "Clear your demo entries and start again?",
                "உங்கள் மாதிரிப் பதிவுகளை நீக்கி மீண்டும் தொடங்கவா?",
              ),
            )
          )
            void refreshPractice(true);
        }}
      >
        <RefreshCw size={14} />
        {t("Reset", "மீட்டமை")}
      </button>
    </div>
  );
}
async function getAttachment(row, data, actor) {
  const file = live
    ? await (
        await firebaseClient()
      ).call("readEvidence", {
        shop: actor.shop,
        device: actor.device,
        ref: row.id,
      })
    : await practiceEvidence(row.id);
  const bin = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bin], { type: file.mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = file.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function download(file, value) {
  const u = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = u;
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
function Backup({ t, ta, actor, onClose }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function backup(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = form.elements.password.value;
    if (password !== form.elements.repeat.value) {
      setMessage(t("Passwords differ", "கடவுச்சொற்கள் வேறுபடுகின்றன"));
      return;
    }
    setBusy(true);
    try {
      const client = await firebaseClient();
      const records = await client.call("backup", {shop: actor.shop, device: actor.device});
      if (!Array.isArray(records) || !records.length) throw Error("No ledger records received");
      const { encryptLedger, openLedger } = await import("./backup.js");
      const backup = await encryptLedger(records, password);
      // Open it again before it is saved, so a bad file is never taken for a backup.
      if ((await openLedger(backup, password)).length !== records.length)
        throw Error("The backup could not be checked. Try again");
      download("visagam-" + businessDay() + ".encrypted.json", backup);
      form.reset();
      setMessage(t(`Backup checked: ${records.length} records. It is in your Downloads folder. Copy it to a USB drive or another computer.`,
        `நகல் சரிபார்க்கப்பட்டது: ${records.length} பதிவுகள். அது Downloads கோப்புறையில் உள்ளது. USB அல்லது வேறு கணினியில் பிரதி எடுக்கவும்.`));
      void sync();
    } catch (error) {
      setMessage(sayError(error, ta));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t("Encrypted backup", "பாதுகாக்கப்பட்ட நகல்")} onClose={onClose}>
      <form className="access-form" onSubmit={backup}>
        <p>{t("Includes synced shop records and attachments. Keep the backup password separately for recovery.",
              "ஒத்திசைத்த பதிவுகளும் ஆவணங்களும் சேரும். கடவுச்சொல்லை தனியே பாதுகாக்கவும்.")}</p>
        <label>{t("Backup password · 14 or more characters", "கடவுச்சொல் · குறைந்தது 14 எழுத்துகள்")}
          <input name="password" type="password" minLength={14} required autoComplete="new-password" /></label>
        <label>{t("Repeat password", "மீண்டும் உள்ளிடவும்")}
          <input name="repeat" type="password" required autoComplete="new-password" /></label>
        <button disabled={busy} className="button primary">{t("Download backup", "நகலைப் பதிவிறக்கு")}</button>
        <p role="status">{message}</p>
      </form>
    </Modal>
  );
}

export default function App() {
  const [state, setState] = useState(snapshot),
    [page, P] = useState("overview"),
    [tab, T] = useState(""),
    [modal, A] = useState(null),
    [q, Q] = useState(""),
    [online, O] = useState(navigator.onLine),
    [mobile, N] = useState(false),
    [toast, S] = useState(""),
    [saved, V] = useState(null),
    [ta, L] = useState(localStorage.getItem("visagam-lang") === "ta");
  const t = (en, tm) => (ta ? tm : en);
  useEffect(() => {
    const unsub = subscribe(() => setState({ ...snapshot() }));
    init()
      .then(() => setState({ ...snapshot() }))
      .catch((e) => S(both(e)));
    const change = () => O(navigator.onLine);
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    // A phone that is not looked at asks for nothing. It asks at once when it is opened again.
    const look = () => !document.hidden && void sync();
    const timer = setInterval(look, 60000);
    document.addEventListener("visibilitychange", look);
    return () => {
      unsub();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = ta ? "ta" : "en";
    localStorage.setItem("visagam-lang", ta ? "ta" : "en");
  }, [ta]);
  const open = Boolean(state.cache?.data);
  useEffect(() => {
    document.documentElement.dataset.lang = open ? (ta ? "ta" : "en") : "both";
  }, [ta, open]);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => S(""), 6000);
      return () => clearTimeout(id);
    }
  }, [toast]);
  // The sample data was replaced, so an open form may name entries that are gone.
  const started = state.cache?.started,
    sample = useRef(started);
  useEffect(() => {
    if (sample.current && sample.current !== started) {
      A(null);
      V(null);
      S(say(freshSample, ta));
    }
    sample.current = started;
  }, [started]);
  const data = state.cache?.data,
    actor = state.session;
  const stage = data?.settings.shop?.stage || "1a";
  const visibleRelease = (id) =>
    !live ||
    ["1a", "1b", "1c", "2"].indexOf(stage) >=
      ({ dispatch: 1, wages: 2, vehicles: 3 }[id] || 0);
  const available = pages
    .filter(([id]) => visibleRelease(id))
    .filter(([id]) => id !== "dues" || (actor && maySend(actor)))
    .filter(
      ([id]) =>
        actor?.role !== "driver" ||
        ["overview", "collections", "dispatch", "close", "setup"].includes(id),
    );
  function go(id) {
    P(id);
    T("");
    Q("");
    N(false);
  }
  const act = (id, args = {}) => {
    if (forms[id]) V(null);
    A({ id, ...args });
  };
  if (!data)
    return live ? (
      <Login s={state} />
    ) : (
      <div className="login">
        <Brand />
        <p>{toast || "Opening the practice shop… · பயிற்சிக் கடை திறக்கிறது…"}</p>
      </div>
    );
  const current = available.find((x) => x[0] === page) || pages[0],
    primary = {
      overview: actor.role === "driver" ? "receipt" : "sale",
      sales: "sale",
      collections: "receipt",
      dues: "receipt",
      close: "count",
      dispatch: "trip",
      wages: "wage",
      vehicles: "hire",
      setup: "opening",
    }[page];
  const asksOwner = !!data.settings.shop?.askOwner;
  const actions = (menus[page] || [])
    .filter((id) => hasSms || id !== "messageRetry")
    // Credit is reserved for a phone only when the owner decides about credit.
    .filter((id) => asksOwner || id !== "reserveCredit")
    .filter((id) => roles[id]?.includes(actor.role));
  const tabs = (groupTables[page] || [])
    .filter((id) => hasSms || id !== "messages")
    .filter((id) => id !== "approvals" || asksOwner || Object.keys(data.approvals).length > 0)
    // Cashiers receive worker names only, so this table would show wrong zeros.
    .filter((id) => id !== "workers" || actor.role === "owner")
    .filter(
      (id) =>
        actor.role !== "driver" ||
        [
          "receipts",
          "funds",
          "books",
          "trips",
          "devices",
          "events",
          "queue",
        ].includes(id),
    );
  const table = tabs.includes(tab) ? tab : tabs[0];
  const queue = state.cache.queue || [];
  const openDayList = daysNotClosed(data),
    waiting = waitingBills(data),
    toVerify = unverified(data);
  const openTab = (id, name = "") => {
    go(id);
    T(name);
  };
  const values =
    table === "queue"
      ? queue
      : table === "unverified"
        ? toVerify
        : table === "loads"
          ? billsOf(data)
          : Object.values(data[table] || {});
  // Newest first. Rows without a time keep the order they were saved in.
  const madeAt = (x) => x.at ?? x.seq ?? (x.day ? Date.parse(x.day) : 0);
  const filtered = values
    .slice()
    .reverse()
    .sort((a, b) => (b.day || "").localeCompare(a.day || "") || madeAt(b) - madeAt(a))
    .filter(
      (row) =>
        !q ||
        (data.customers[row.customer]?.name || "")
          .toLowerCase()
          .includes(q.toLowerCase()) ||
        Object.values(row).flatMap(texts).some((v) =>
          withNames(data, v, ta).toLowerCase().includes(q.toLowerCase()),
        ),
    );
  if (table === "approvals")
    filtered.sort((a, b) => (b.status === "waiting") - (a.status === "waiting"));
  return (
    <div className="app-shell">
      {mobile && (
        <button
          className="scrim"
          aria-label={t("Close navigation", "பட்டியலை மூடு")}
          onClick={() => N(false)}
        />
      )}
      <aside className={mobile ? "sidebar show" : "sidebar"}>
        <Brand />
        <div className="nav-label">{t("WORKSPACE", "பணியிடம்")}</div>
        <nav>
          {available
            .filter((x) => x[0] !== "setup")
            .map(([id, en, tm, Icon]) => (
              <button
                key={id}
                onClick={() => go(id)}
                className={page === id ? "selected" : ""}
              >
                <Icon size={18} />
                {ta ? tm : en}
              </button>
            ))}
        </nav>
        <div className="nav-end">
          <button
            className={page === "setup" ? "selected" : ""}
            onClick={() => go("setup")}
          >
            <Settings2 size={18} />
            {t("Shop settings", "கடை அமைப்புகள்")}
          </button>
          <div className="profile">
            <span>
              {actor.role === "owner" ? "VB" : actor.role[0].toUpperCase()}
            </span>
            <div>
              <b>{personName(data, actor.uid, ta)}</b>
              <small>{roleName(actor.role, ta)}</small>
            </div>
            {live && (
              <button aria-label={t("Sign out", "வெளியேறு")} onClick={logout}>
                <LogOut size={16} />
              </button>
            )}
          </div>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="crumb">
            <button
              className="mobile-toggle icon-button"
              aria-label={t("Open navigation", "பட்டியலைத் திற")}
              onClick={() => N(true)}
            >
              <Menu size={20} />
            </button>
            <span className="storemark">
              <House size={15} />
            </span>
            <img
              className="header-logo"
              src="/visagam-logo.png"
              alt="Visagam Building Materials"
            />
            <span>/</span>
            <span className="crumb-page">{current[ta ? 2 : 1]}</span>
          </div>
          <div className="top-actions">
            <span className={"connection " + (!online ? "disconnected" : "")}>
              <i />
              {online ? t("Online", "இணையம்") : t("Offline", "இணையமில்லை")}
            </span>
            <button className="lang" onClick={() => L(!ta)}>
              {ta ? "English" : "தமிழ்"}
            </button>
          </div>
        </header>
        {!live && (
          <DemoBar
            role={actor.role}
            t={t}
            ta={ta}
            onRole={(role) => {
              A(null);
              V(null);
              go("overview");
              void showAs(role);
            }}
          />
        )}
        <div className="content">
          <div className="page-heading">
            <div>
              <span className="eyebrow date">
                <CalendarDays size={13} />
                {dateLabel(businessDay(), ta, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </span>
              <h1>
                {page === "overview"
                  ? t("Daily overview", "இன்றைய மேலோட்டம்")
                  : current[ta ? 2 : 1]}
              </h1>
              <p>
                {!live
                  ? t("Practice data", "பயிற்சி தரவு")
                  : data.settings.shop?.scope || "Pilot"}{" "}
                <span>·</span> {live ? t("Sayalkudi shop", "சாயல்குடி கடை") : t("Demo shop", "மாதிரி கடை")}
                {sharedSite && <button className="text-btn" onClick={() => location.assign(live ? "/?mode=demo#practice" : "/")}>
                  {live ? t("Practice", "பயிற்சி") : t("Back to shop", "கடைக்கு திரும்பு")}
                </button>}
              </p>
            </div>
            {roles[primary]?.includes(actor.role) && (
              <button className="button primary" onClick={() => act(primary)}>
                <Plus size={17} />
                {forms[primary][0][ta ? 1 : 0]}
              </button>
            )}
          </div>
          {saved && (
            <SavedPanel {...{ saved, data, queue, actor, t, ta, act }} onClose={() => V(null)} />
          )}
          {openDayList.length > 0 && (
            <div className="notice">
              <span>
                <b>{t("Not closed yet:", "இன்னும் முடிக்காத நாட்கள்:")} {openDayList.map((d) => dateLabel(d, ta)).join(", ")}</b>
                {" · "}
                {t("Sales can continue. Count the drawer and close each day, oldest first.",
                  "விற்பனையைத் தொடரலாம். கல்லாவை எண்ணி, பழைய நாளில் இருந்து ஒவ்வொரு நாளையும் முடிக்கவும்.")}
              </span>
              {page !== "close" && <button onClick={() => go("close")}>{t("Review close", "கணக்கை சரிபார்")}</button>}
            </div>
          )}
          {actor.role === "owner" && waiting.length > 0 && table !== "approvals" && (
            <div className="notice">
              <span>{t("Bills waiting for your approval:", "உங்கள் ஒப்புதலுக்குக் காத்திருக்கும் பில்கள்:")} <b>{waiting.length}</b></span>
              <button onClick={() => openTab("sales", "approvals")}>{t("See bills", "பில்களைப் பார்")}</button>
            </div>
          )}
          {roles.verify.includes(actor.role) && toVerify.length > 0 && page !== "overview" && table !== "unverified" && (
            <div className="notice">
              <span>
                {t("UPI and Bank payments to verify:", "சரிபார்க்க வேண்டிய யூபிஐ / வங்கிப் பணம்:")}{" "}
                <b>{toVerify.length} · {rupees(sum(toVerify, "amount"))}</b>
              </span>
              <button onClick={() => openTab("collections", "unverified")}>{t("See payments", "பணத்தைப் பார்")}</button>
            </div>
          )}
          {(state.lastError || queue.length > 0) && (
            <div className="notice">
              <span>
                {[
                  sayError(state.lastError, ta),
                  queue.length > 0 &&
                    queue.length +
                      " " +
                      t(
                        "device entries awaiting sync or review",
                        "சாதன பதிவுகள் நிலுவை",
                      ),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <button
                onClick={() => {
                  go("setup");
                  T("queue");
                  void sync();
                }}
              >
                {t("Review", "ஆய்வு")}
              </button>
            </div>
          )}
          {page === "overview" ? (
            <Dashboard
              data={data}
              actor={actor}
              t={t}
              ta={ta}
              go={openTab}
              act={act}
            />
          ) : (
            <>
              <div className="actions" key={page}>
                {actions
                  .filter((a) => a !== primary)
                  .slice(0, 1)
                  .map((id) => (
                    <button key={id} onClick={() => act(id)}>
                      {forms[id][0][ta ? 1 : 0]}
                      <Plus size={13} />
                    </button>
                  ))}
                {actions.filter((a) => a !== primary).length > 1 && (
                  <details className="more-actions">
                    <summary>{t("More actions", "மேலும் செயல்கள்")}</summary>
                    <div>
                      {actions
                        .filter((a) => a !== primary)
                        .slice(1)
                        .map((id) => (
                          <button
                            key={id}
                            onClick={(ev) => {
                              ev.currentTarget.closest("details").open = false;
                              act(id);
                            }}
                          >
                            {forms[id][0][ta ? 1 : 0]}
                          </button>
                        ))}
                    </div>
                  </details>
                )}
              </div>
              {page === "close" && actor.role !== "driver" && (
                <Reconcile data={data} actor={actor} t={t} ta={ta} queue={queue} />
              )}
              {page === "setup" && actor.role === "owner" && (
                <>
                  <div className="setup-lists">
                    <button className="button secondary" disabled={!online} onClick={() => act("importCustomers")}>
                      {t("Import customers and old dues", "வாடிக்கையாளர், பழைய நிலுவை சேர்")}
                    </button>
                    <button className="button secondary" onClick={() => act("import")}>
                      {t("Import signed openings", "தொடக்க இருப்பு இறக்குமதி")}
                    </button>
                  </div>
                  <ExportLists {...{ data, t, ta }} />
                </>
              )}
              {page === "setup" && (
                <div className="ops-line">
                  <span>
                    {freeShared ? t("Last database snapshot", "கடைசி தரவுத்தள நகல்") : t("Last server backup", "கடைசி காப்புப்பிரதி")}:{" "}
                    {data.settings.backup?.at
                      ? new Date(data.settings.backup.at).toLocaleString()
                      : t("No verified backup yet", "இன்னும் உறுதிசெய்யப்படவில்லை")}
                  </span>
                  {freeShared && actor.role === "owner" && (
                    <span>
                      {t("Last backup you downloaded", "நீங்கள் கடைசியாகப் பதிவிறக்கிய நகல்")}:{" "}
                      {data.settings.backupDownload?.at
                        ? new Date(data.settings.backupDownload.at).toLocaleString(ta ? "ta-IN" : "en-IN")
                        : t("Never", "இதுவரை இல்லை")}
                    </span>
                  )}
                  {actor.role === "owner" && (
                    <button
                      className="text-btn"
                      onClick={() => download("visagam-workspace.json", data)}
                    >
                      <Download size={15} />
                      {t("Export records", "பதிவிறக்கு")}
                    </button>
                  )}
                  {freeShared && actor.role === "owner" && (
                    <button disabled={!online} onClick={() => act("backup")}>
                      {t("Encrypted backup", "பாதுகாக்கப்பட்ட நகல்")}
                    </button>
                  )}
                  {live && actor.role === "owner" && (
                    <button onClick={() => act("access")}>
                      {t("Manage access", "அனுமதி")}
                    </button>
                  )}
                </div>
              )}
              {page === "dues" && maySend(actor) && <Dues {...{ data, t, ta, act }} />}
              {table && <section className="panel table-panel">
                <div className="tabs">
                  {tabs.map((k) => (
                    <button
                      className={table === k ? "active" : ""}
                      key={k}
                      onClick={() => {
                        T(k);
                        Q("");
                      }}
                    >
                      {tableNames[k][ta ? 1 : 0]}
                    </button>
                  ))}
                </div>
                <div className="panel-heading">
                  <h2>{tableNames[table]?.[ta ? 1 : 0]}</h2>
                  <label className="search">
                    <Search size={15} />
                    <input
                      aria-label={t("Search records", "தேடுக")}
                      placeholder={t("Search records", "தேடுக")}
                      value={q}
                      onChange={(e) => Q(e.target.value)}
                    />
                  </label>
                </div>
                {table === "unverified" ? (
                  <UnverifiedList {...{ rows: filtered, data, actor, t, ta, act }} />
                ) : (
                  <Register
                    table={table}
                    canRename={actor.role === "owner"}
                    rows={filtered}
                    act={act}
                    data={data}
                    t={t}
                    ta={ta}
                  />
                )}
              </section>}
            </>
          )}
          <footer className="footer">
            <span>
              <Layers3 size={13} /> Visagam Building Materials
            </span>
            <span>
              {live
                ? t("Shared shop ledger", "பகிர்ந்த கடை கணக்கு")
                : t(
                    "Practice workspace · saved on this device",
                    "பயிற்சி பணியிடம் · சாதனத்தில் சேமிப்பு",
                  )}
            </span>
          </footer>
        </div>
      </main>
      {modal &&
        (modal.id === "statement" && modal.table === "receipts" ? (
          <PrintReceipt
            row={data.receipts[modal.row.id] || modal.row}
            {...{ data, queue, actor, act, ta, auto: modal.auto }}
            onReverse={
              actor.role === "owner"
                ? () => act("reverseReceipt", { initial: { ref: modal.row.id } })
                : null
            }
            onClose={() => A(null)}
          />
        ) : modal.id === "statement" ? (
          <PrintStatement row={modal.row} {...{ data, queue, actor, act, ta }} onClose={() => A(null)} />
        ) : modal.id === "message" ? (
          <Message ask={modal.ask} {...{ data, updated: state.cache.updated, online, t, ta, act }} onClose={() => A(null)} />
        ) : modal.id === "slip" ? (
          <PrintSlip event={modal.row} {...{ data, queue, ta, auto: modal.auto }} onClose={() => A(null)} />
        ) : modal.id === "importCustomers" ? (
          <ImportCustomers
            {...{ data, t, ta }}
            onSaved={(n) => S(t(`${n} customers saved`, `${n} வாடிக்கையாளர்கள் சேமிக்கப்பட்டனர்`))}
            onClose={() => A(null)}
          />
        ) : modal.id === "import" ? (
          <OpeningImport t={t} ta={ta} onClose={() => A(null)} />
        ) : modal.id === "approval" ? (
          <Approval
            {...{ row: modal.row, data, actor, t, ta, act }}
            onSaved={(r, type) =>
              type === "approveBill"
                ? V({ id: r.id, load: modal.row.details.load, text: t("Bill approved", "பில் ஏற்கப்பட்டது") })
                : S(t("Bill refused", "பில் மறுக்கப்பட்டது"))
            }
            onClose={() => A((open) => (open === modal ? null : open))}
          />
        ) : modal.id === "print" ? (
          <PrintBill
            actor={actor}
            act={act}
            queue={queue}
            auto={modal.auto}
            row={modal.row}
            data={data}
            ta={ta}
            onCancelBill={
              actor.role === "owner"
                ? () => act("cancelBill", { initial: { ref: billOf(data, modal.row).id } })
                : null
            }
            onClose={() => A(null)}
          />
        ) : modal.id === "backup" ? (
          <Backup t={t} ta={ta} actor={actor} onClose={() => A(null)} />
        ) : modal.id === "access" ? (
          <Access t={t} ta={ta} data={data} onClose={() => A(null)} />
        ) : modal.id === "detail" ? (
          <Modal
            title={tableNames[modal.table][ta ? 1 : 0]}
            onClose={() => A(null)}
          >
            <dl className="details">
              {Object.entries(modal.row)
                .filter(([k]) => k !== "fingerprint")
                .map(([k, v]) => (
                  <React.Fragment key={k}>
                    <dt>{k}</dt>
                    <dd>
                      {withNames(data, typeof v === "object" ? JSON.stringify(v) : v, ta)}
                    </dd>
                  </React.Fragment>
                ))}
            </dl>
            {modal.table === "reviews" &&
              modal.row.status === "open" &&
              nameReasons.includes(modal.row.reason) &&
              roles[modal.row.type].includes(actor.role) && (
                <button
                  className="button primary"
                  onClick={() =>
                    act(modal.row.type, { initial: refill(modal.row.type, modal.row.p) })
                  }
                >
                  {t("Enter again with the right name", "சரியான பெயருடன் மீண்டும் பதிவு செய்")}
                </button>
              )}
            {modal.row.attachment && (
              <button
                className="button secondary"
                onClick={() =>
                  getAttachment(modal.row, data, actor).catch((e) =>
                    S(sayError(e, ta)),
                  )
                }
              >
                {t("Download document", "ஆவணம் பதிவிறக்கு")}
              </button>
            )}
            {modal.table === "queue" &&
              ["sale", "jcb"].includes(modal.row.type) &&
              modal.row.state !== "rejected" && (
                <button className="button primary" onClick={() => act("slip", { row: modal.row })}>
                  {t("Print provisional slip", "தற்காலிக சீட்டை அச்சிடு")}
                </button>
              )}
            {modal.table === "queue" && (
              <button
                className="button secondary"
                onClick={async () =>
                  download("visagam-device-queue.json", await exportQueue())
                }
              >
                {t("Export device records", "சாதனப் பதிவுகளைப் பதிவிறக்கு")}
              </button>
            )}
            {modal.table === "queue" && modal.row.state === "rejected" && (
              <button
                className="button primary"
                onClick={async () => {
                  try {
                    await referEntry(modal.row.id);
                    A(null);
                    S(
                      t(
                        "Sent to owner review",
                        "உரிமையாளர் ஆய்வுக்கு அனுப்பப்பட்டது",
                      ),
                    );
                  } catch (e) {
                    S(sayError(e, ta));
                  }
                }}
              >
                {t("Send to owner review", "உரிமையாளர் ஆய்வுக்கு அனுப்பு")}
              </button>
            )}
          </Modal>
        ) : (
          <Entry
            action={modal.id}
            initial={modal.initial}
            ta={ta}
            actor={actor}
            workspace={state.cache}
            data={data}
            onClose={() => A((open) => (open === modal ? null : open))}
            onSaved={(r) => {
              const text =
                (r.bill ? t("Bill ", "பில் ") + r.bill + " · " : "") + (r.status === "waiting"
                  ? t("Waiting for owner approval.", "உரிமையாளர் ஒப்புதலுக்குக் காத்திருக்கிறது.") +
                    (modal.id === "sale" ? " " + t("Do not deliver yet.", "இன்னும் விநியோகிக்க வேண்டாம்.") : "")
                  : r.status === "review"
                  ? say(r.reason, ta)
                  : r.receiptNumber
                    ? t("Receipt ", "ரசீது ") +
                      r.receiptNumber +
                      " · " +
                      (r.status === "queued"
                        ? t("Saved on this device", "சாதனத்தில் சேமிக்கப்பட்டது")
                        : t("Saved", "சேமிக்கப்பட்டது"))
                    : r.status === "queued"
                      ? t("Saved on this device", "சாதனத்தில் சேமிக்கப்பட்டது")
                      : t("Entry posted", "பதிவு சேமிக்கப்பட்டது"));
              // A customer who may have the bill in WhatsApp should hear that it is cancelled.
              const cancelled = modal.id === "cancelBill" && data.loads[r.ref];
              if (modal.next) A(modal.next);
              if (["sale", "jcb", "receipt"].includes(modal.id)) V({ ...r, text });
              else if (cancelled && openedBefore(billOf(data, cancelled))) V({ ...r, load: r.ref, text });
              else S(text);
            }}
          />
        ))}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
          <button onClick={() => S("")} aria-label={t("Dismiss", "மூடு")}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

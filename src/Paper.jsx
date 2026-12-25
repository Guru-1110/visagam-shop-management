// Bills and payment receipts, on receipt rolls (80 and 58 mm) and on A4 or A5 paper.
// The browser draws the letters, so Tamil prints the same as it looks on the screen.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Check, Printer, X } from "lucide-react";
import {
  billItems, businessDay, deliveryStop, holdsDelivery, itemAmount, jcbWork, printSizes, roles, saleTotal, slipCode,
} from "../functions/ledger.js";
import { billOf, deliveryFor, unverified, waitingFor } from "./bills.js";
import { Modal, PaymentActions, PaymentMark, rupees } from "./Entry.jsx";
import { SendButton, maySend } from "./Dues.jsx";
import { itemText, optionsTa } from "./forms.js";
import { say } from "./messages.js";
import { cancelToTell } from "./reminders.js";
import { personName } from "./names.js";
import { statementOf } from "./statement.js";
import { submit } from "./store.js";

// Contact details come from the private settings file, so they stay out of git.
const shopAddress = (import.meta.env.VITE_SHOP_ADDRESS || "").split("\n").filter(Boolean),
  shopPhone = import.meta.env.VITE_SHOP_PHONE || "",
  shopGstin = import.meta.env.VITE_SHOP_GSTIN || "";
const rolls = { "80 mm": 80, "58 mm": 58 },
  margins = { A4: 12, A5: 8 };
const millimetres = (px) => (px * 25.4) / 96;
const sizeClass = (size) => "paper-" + size.replace(" mm", "").toLowerCase();

// Chrome needs the length of the page. For a roll it is the length of this bill, so no paper
// is wasted. It stays longer than it is wide, or the printer would turn it sideways.
function pageRule(size, sheet) {
  const width = rolls[size];
  if (!width) return `@page { size: ${size}; margin: ${margins[size]}mm; }`;
  const length = Math.max(width + 1, Math.ceil(millimetres(sheet.getBoundingClientRect().height)) + 2);
  return `@page { size: ${width}mm ${length}mm; margin: 0; }`;
}

// Was this already printed, here or on another phone?
const printedBefore = (rows, queue, kind) =>
  rows.length > 0 &&
  rows.every(
    (r) =>
      r.printed > 0 ||
      queue.some((e) => e.type === "printed" && e.p.kind === kind && e.p.ref === r.id),
  );

function PaperModal({ title, kind, rows, marks, queue, data, t, auto, tools, foot, onClose, children }) {
  // Only bills and receipts have an original. A slip or a statement can be printed again.
  const counted = ["bill", "receipt"].includes(kind),
    again = counted && printedBefore(rows, queue, kind),
    [size, setSize] = useState(() => {
      const chosen = data.settings.shop?.printSize;
      return printSizes.includes(chosen) ? chosen : printSizes[0];
    }),
    // What the paper being printed now says. It must not change while Chrome is printing.
    [copy, setCopy] = useState(null),
    sheet = useRef(),
    page = useRef(),
    busy = useRef(false);
  const fit = () => {
    page.current.textContent = pageRule(size, sheet.current);
  };
  useLayoutEffect(() => {
    page.current = document.head.appendChild(document.createElement("style"));
    return () => page.current.remove();
  }, []);
  useLayoutEffect(fit);
  async function print() {
    if (busy.current) return;
    busy.current = true;
    flushSync(() => setCopy(again ? "duplicate" : "original"));
    // Note the print first, so closing the app cannot give a second "original". The note is
    // kept on this device; a slow connection must not hold up the paper.
    if (counted) await Promise.race([
      submit("printed", { kind, ref: rows[0].id }, businessDay(), null, false).catch(() => {}),
      new Promise((ok) => setTimeout(ok, 1500)),
    ]);
    await Promise.all([...sheet.current.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
    window.print();
    busy.current = false;
  }
  const latest = useRef();
  latest.current = { copy, auto, onClose };
  useEffect(() => {
    const before = () => {
      // Printed from Chrome's own menu, so nothing was noted. Never call that an original.
      if (!latest.current.copy && counted) flushSync(() => setCopy("duplicate"));
    };
    const after = () => {
      setCopy(null);
      if (latest.current.auto) latest.current.onClose();
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    if (auto) void print();
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  const duplicate = copy ? copy === "duplicate" : again;
  return (
    <Modal title={title} onClose={onClose} wide>
      {tools && <div className="paper-tools">{tools}</div>}
      <div className="paper-desk">
        <article ref={sheet} className={"print-bill paper " + sizeClass(size)}>
          <header className="paper-head">
            <img src="/logo-print.png" alt="" />
            <address>
              <strong>Visagam Building Materials</strong>
              {shopAddress.map((line) => <div key={line}>{line}</div>)}
              {shopPhone && <div>{t("Phone", "தொலைபேசி")} <span className="whole">{shopPhone}</span></div>}
              {shopGstin && <div>GSTIN {shopGstin}</div>}
            </address>
          </header>
          {[...marks, duplicate && t("DUPLICATE", "நகல்")].filter(Boolean).map((mark) => (
            <p className="paper-mark" key={mark}>{mark}</p>
          ))}
          {children}
        </article>
      </div>
      <div className="modal-foot">
        {foot}
        <label className="paper-size">
          <span>{t("Size", "அளவு")}</span>
          <select value={size} onChange={(e) => setSize(e.target.value)}>
            {printSizes.map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <button className="button primary" onClick={print}>
          <Printer size={18} />
          {t("Print / Save PDF", "அச்சிடு / PDF சேமி")}
        </button>
      </div>
    </Modal>
  );
}
// Amounts and dates never break. "text" is for names, which can be long and use the full width.
const Facts = ({ rows }) => (
  <dl className="paper-facts">
    {rows.filter(Boolean).map(([label, value, kind]) => (
      <div key={label} className={kind}>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);
const format = (at, ta, options) =>
  new Intl.DateTimeFormat(ta ? "ta-IN" : "en-IN", { timeZone: "Asia/Kolkata", ...options }).format(new Date(at));
const dateText = (day, ta) =>
  format(day + "T12:00:00+05:30", ta, { day: "numeric", month: "short", year: "numeric" });
// Entries from before this version have no time, and an old entry can arrive a day later.
const when = (row, ta) =>
  dateText(row.day, ta) +
  (row.at && businessDay(new Date(row.at)) === row.day
    ? ", " + format(row.at, ta, { hour: "numeric", minute: "2-digit" })
    : "");
const add = (rows, field) => rows.reduce((n, x) => n + (x[field] || 0), 0);
const rows = (data, table, customer) => Object.values(data[table]).filter((x) => x.customer === customer);

// The items of a bill or a slip.
function Items({ lines, t, ta }) {
  const unit = (x) => (ta ? optionsTa[x] || x : x);
  return (
    <table className="paper-items">
      <thead>
        <tr>
          <th>{t("Item", "பொருள்")}</th>
          <th>{t("Qty", "அளவு")}</th>
          <th>{t("Rate", "விலை")}</th>
          <th>{t("Amount", "தொகை")}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.id}>
            <td>{line.material}</td>
            <td>
              {line.working
                ? line.working + " " + t("min", "நிமிடம்")
                : line.quantity == null
                  ? "—"
                  : (line.quantity / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 }) + " " + unit(line.unit)}
            </td>
            <td>{line.rate == null ? "—" : rupees(line.rate) + (line.working ? t("/hour", "/மணி") : "")}</td>
            <td>
              {rupees(
                line.amount ??
                  line.total - (line.travelFee || 0) - (line.delivery || 0) - (line.tax || 0),
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
export function PrintBill({ row, data, queue, ta, actor, act, auto, onClose, onCancelBill }) {
  const t = (a, b) => (ta ? b : a);
  const bill = billOf(data, row),
    { lines, total, due } = bill,
    paid = row.cancelled ? 0 : total - due;
  const heads = lines.filter((x) => !x.part),
    checks = heads.map((x) => deliveryFor(data, x)),
    state = ["hold", "unpaid", "warn"].find((x) => checks.includes(x)),
    held = heads[checks.indexOf(state)];
  // Bank money on this bill that nobody has found in the bank yet.
  const pending = unverified(data).filter((r) => !row.cancelled && lines.some((x) => x.id === r.target)),
    checking = Math.min(due, add(pending, "amount")),
    ways = [...new Set(pending.map((r) => (ta ? optionsTa[r.mode] : r.mode)))].join(", ");
  const sites = [...new Set(lines.map((x) => x.site).filter(Boolean))],
    dueDates = lines.filter((x) => x.due > 0).map((x) => x.dueDate).sort();
  return (
    <PaperModal
      {...{ data, queue, t, auto, onClose }}
      title={t("Bill", "பில்")}
      kind="bill"
      rows={lines}
      marks={[
        row.cancelled && t("CANCELLED", "ரத்து செய்யப்பட்டது"),
        say(deliveryStop(state), ta) ||
          (pending.length > 0 && t("Payment not verified", "பணம் சரிபார்க்கப்படவில்லை")),
      ]}
      tools={
        (state === "warn" || ((state || pending.length > 0) && roles.verify.includes(actor.role))) && (
          <>
            {state === "warn" && <PaymentMark {...{ state, t, ta }} />}
            {roles.verify.includes(actor.role) &&
              (pending.length ? pending : [undefined]).map((receipt, i) => (
                <PaymentActions key={receipt?.id || i} {...{ receipt, load: !i && held, state: state || "clear", t, ta, act }} />
              ))}
          </>
        )
      }
      foot={
        <>
          {onCancelBill && !row.cancelled && (
            <button className="button secondary" onClick={onCancelBill}>
              {t("Cancel bill", "பில்லை ரத்து செய்")}
            </button>
          )}
          {maySend(actor) && <SendBill {...{ bill, act, t, ta }} />}
        </>
      }
    >
      <h2>{t("Sales bill", "விற்பனை பில்")} · {row.bill}</h2>
      <Facts
        rows={[
          [t("Date", "தேதி"), when(lines[0] || row, ta)],
          [t("Customer", "வாடிக்கையாளர்"), data.customers[row.customer]?.name || row.customer, "text"],
          sites.length > 0 && [t("Site", "இடம்"), sites.join(", "), "text"],
          lines[0].slip && [t("Slip code", "சீட்டு குறியீடு"), lines[0].slip],
        ]}
      />
      <Items {...{ lines, t, ta }} />
      <Facts
        rows={[
          ...[
            [t("Travel", "பயணம்"), "travelFee"],
            [t("Delivery", "போக்குவரத்து"), "delivery"],
            [t("Tax", "வரி"), "tax"],
          ].map(([label, field]) => add(lines, field) > 0 && [label, rupees(add(lines, field))]),
          [t("Bill total", "பில் மொத்தம்"), rupees(total), "strong"],
          [t("Paid", "செலுத்தியது"), rupees(paid)],
          [t("Balance due", "நிலுவை"), rupees(due), "strong"],
          checking > 0 && [
            `${t("Of this, being verified", "இதில் சரிபார்ப்பில் உள்ளது")} (${ways})`,
            rupees(checking),
          ],
          due > 0 && [t("Due date", "கெடு தேதி"), dateText(dueDates[0], ta)],
        ]}
      />
    </PaperModal>
  );
}

// For a bill, or to say that a bill the customer may have in WhatsApp is cancelled.
function SendBill({ bill, act, t, ta }) {
  if (!bill.cancelled) return <SendButton {...{ act, t, ta }} ask={{ kind: "bill", ref: bill.id }} />;
  return (
    cancelToTell(bill) && (
      <SendButton
        {...{ act, t, ta }}
        ask={{ kind: "cancelled", ref: bill.id }}
        label={t("Tell the customer it is cancelled", "ரத்து என வாடிக்கையாளரிடம் சொல்")}
      />
    )
  );
}
export function PrintReceipt({ row, data, queue, actor, act, ta, auto, onClose, onReverse }) {
  const t = (a, b) => (ta ? b : a);
  const waiting = waitingFor(data, row),
    paidFor = new Map();
  for (const [id, amount] of Object.entries(row.allocations)) {
    const bill = data.loads[id]?.bill;
    if (bill) paidFor.set(bill, (paidFor.get(bill) || 0) + amount);
  }
  const target = data.loads[row.target]?.bill;
  return (
    <PaperModal
      {...{ data, queue, t, auto, onClose }}
      title={t("Payment receipt", "பண ரசீது")}
      kind="receipt"
      rows={[row]}
      marks={[
        row.reversed &&
          (row.notReceived ? t("PAYMENT NOT RECEIVED", "பணம் வரவில்லை") : t("CANCELLED", "ரத்து செய்யப்பட்டது")),
        !row.reversed && !row.verified && t("Payment not verified", "பணம் சரிபார்க்கப்படவில்லை"),
      ]}
      tools={
        row.unsent && (
          <p className="callout">
            {t("Saved on this phone. It is sent when the signal returns.", "இந்த போனில் சேமிக்கப்பட்டது. இணைப்பு வந்ததும் அனுப்பப்படும்.")}
          </p>
        )
      }
      foot={
        <>
          {onReverse && !row.unsent && !row.reversed && !row.refunded && (
            <button className="button secondary" onClick={onReverse}>
              {t("Reverse receipt", "ரசீதை ரத்து செய்")}
            </button>
          )}
          {maySend(actor) && !row.unsent && !row.reversed && (
            <SendButton {...{ act, t, ta }} ask={{ kind: "paid", ref: row.id }} />
          )}
        </>
      }
    >
      <h2>{t("Payment receipt", "பண ரசீது")} · {row.book}-{row.serial}</h2>
      <Facts
        rows={[
          [t("Date", "தேதி"), when(row, ta)],
          [t("Customer", "வாடிக்கையாளர்"), data.customers[row.customer]?.name || row.customer, "text"],
          [t("Received", "பெற்றது"), rupees(row.amount), "strong"],
          [
            t("Received by", "பெற்ற முறை"),
            (ta ? optionsTa[row.mode] : row.mode) + (row.bankRef ? " · " + row.bankRef : ""),
            "text",
          ],
          ...[...paidFor].map(([bill, amount]) => [t("For bill", "பில்") + " " + bill, rupees(amount)]),
          !paidFor.size && target && [t("For bill", "பில்"), target, "text"],
          waiting && [t("For", "எதற்கு"), t("a bill waiting for approval", "ஒப்புதலுக்குக் காத்திருக்கும் பில்"), "text"],
          row.held && row.available > 0 && [
            t("Kept for the customer", "வாடிக்கையாளருக்காக வைத்துள்ளது"),
            rupees(row.available),
          ],
          [t("Collector", "வசூலித்தவர்"), personName(data, row.collector, ta), "text"],
        ]}
      />
    </PaperModal>
  );
}

// Every bill and payment of one customer, with the balance after each line.
export function PrintStatement({ row, data, queue, actor, act, ta, onClose }) {
  const t = (a, b) => (ta ? b : a),
    [from, setFrom] = useState(""),
    customer = data.customers[row.id] || row,
    { lines, opening, balance, checking } = statementOf(data, row.id, from),
    way = (r) => (ta ? optionsTa[r.mode] : r.mode) + (r.bankRef ? " " + r.bankRef : ""),
    slip = (r) => `${t("Receipt", "ரசீது")} ${r.book}-${r.serial}`,
    due = rows(data, "loads", row.id).reduce((n, l) => n + l.due, 0);
  const words = {
    old: (l) => `${t("Old balance", "பழைய நிலுவை")} · ${l.bill}`,
    bill: (l) => `${t("Bill", "பில்")} ${l.bill} · ${l.loads.map((x) => itemText(x, ta)).join(", ")}`,
    payment: (l) => `${t("Paid", "செலுத்தியது")} · ${way(l.receipt)} · ${slip(l.receipt)}`,
    checking: (l) => `${way(l.receipt)} ${rupees(l.receipt.amount)} · ${t("being verified", "சரிபார்ப்பில் உள்ளது")} · ${slip(l.receipt)}`,
    missing: (l) => `${way(l.receipt)} ${rupees(l.receipt.amount)} · ${l.receipt.notReceived ? t("not received", "வரவில்லை") : t("cancelled", "ரத்து")} · ${slip(l.receipt)}`,
    reversed: (l) => `${slip(l.receipt)} · ${t("cancelled", "ரத்து")}`,
    refund: (l) => `${t("Money given back", "திருப்பிக் கொடுத்த பணம்")} · ${slip(l.receipt)}`,
    writeoff: (l) => `${t("Balance reduced by the shop", "கடை குறைத்த நிலுவை")} · ${l.bill}`,
    cancelled: (l) => `${t("Bill", "பில்")} ${l.bill} · ${t("cancelled", "ரத்து")}`,
  };
  const signed = (n) => (n ? (n > 0 ? "+" : "−") + rupees(Math.abs(n)) : "—"),
    left = (n) => (n < 0 ? "−" : "") + rupees(Math.abs(n));
  return (
    <PaperModal
      {...{ data, queue, t, onClose }}
      title={t("Customer statement", "வாடிக்கையாளர் கணக்கு")}
      kind="statement"
      rows={[]}
      marks={[]}
      tools={
        <label className="statement-from">
          <span>{t("From date · optional", "எந்த தேதி முதல் · விருப்பம்")}</span>
          <input type="date" max={businessDay()} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
      }
      foot={
        due > 0 && maySend(actor) && (
          <SendButton {...{ act, t, ta }} ask={{ kind: "due", customer: row.id }} opened={customer.reminded} />
        )
      }
    >
      <h2>{t("Customer statement", "வாடிக்கையாளர் கணக்கு")}</h2>
      <Facts
        rows={[
          [t("Customer", "வாடிக்கையாளர்"), customer.name || row.id, "text"],
          [t("Date", "தேதி"), dateText(businessDay(), ta)],
        ]}
      />
      <table className="paper-ledger">
        <thead>
          <tr>
            <th>{t("Details", "விவரம்")}</th>
            <th>{t("Amount", "தொகை")}</th>
            <th>{t("Balance", "நிலுவை")}</th>
          </tr>
        </thead>
        <tbody>
          {from && (
            <tr>
              <td>{t("Balance before", "இதற்கு முந்தைய நிலுவை")} {dateText(from, ta)}</td>
              <td>—</td>
              <td>{left(opening)}</td>
            </tr>
          )}
          {lines.map((l, i) => (
            <tr key={i} className={l.change ? "" : "note"}>
              <td><b className="whole">{dateText(l.day, ta)}</b> · {words[l.kind](l)}</td>
              <td>{signed(l.change)}</td>
              <td>{left(l.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!lines.length && <p>{t("No entries.", "பதிவுகள் இல்லை.")}</p>}
      <Facts
        rows={[
          balance < 0
            ? [t("Advance with the shop", "கடையில் உள்ள முன்பணம்"), rupees(-balance), "strong"]
            : [t("Balance due", "நிலுவை"), rupees(balance), "strong"],
          checking > 0 && [t("Being verified, not counted as paid", "சரிபார்ப்பில் உள்ளது, இன்னும் கழிக்கவில்லை"), rupees(checking), "text"],
        ]}
      />
    </PaperModal>
  );
}

// The bill as it is known on this phone, before it is sent and gets its number.
function unsentBill({ type, p }) {
  if (type === "sale")
    return { lines: billItems(p).map((x) => ({ ...x, id: x.load, amount: itemAmount(x) })), total: saleTotal(p) };
  const work = jcbWork(p);
  return {
    ...work,
    lines: [{ ...work, id: p.load, material: "JCB", unit: "hour", rate: p.rate, amount: work.total - work.travelFee }],
  };
}
// For a customer who cannot wait for the signal. It never looks like a bill.
export function PrintSlip({ event, data, queue, ta, auto, onClose }) {
  const t = (a, b) => (ta ? b : a),
    { p } = event,
    { lines, total, travelFee } = unsentBill(event),
    cash = p.paid || 0,
    due = total - cash,
    later = p.payLater && !p.reserve && !p.approve,
    noDelivery = t("Do not deliver yet", "இன்னும் விநியோகிக்க வேண்டாம்"),
    sale = event.type === "sale",
    hold = sale && holdsDelivery(data.settings.shop) ? " " + noDelivery : "",
    asks = sale && data.settings.shop?.askOwner;
  return (
    <PaperModal
      {...{ data, queue, t, auto, onClose }}
      title={t("Provisional slip", "தற்காலிக சீட்டு")}
      kind="slip"
      rows={[event]}
      marks={[
        t("Not a final bill", "இது இறுதி பில் அல்ல"),
        p.digital > 0 && t("Payment not verified.", "பணம் சரிபார்க்கப்படவில்லை.") + hold,
        later && asks && t("Credit not confirmed yet.", "கடன் இன்னும் உறுதியாகவில்லை.") + " " + noDelivery,
      ]}
    >
      <h2>{t("Provisional slip", "தற்காலிக சீட்டு")}</h2>
      <Facts
        rows={[
          [t("Slip code", "சீட்டு குறியீடு"), slipCode(event.id), "strong"],
          [t("Date", "தேதி"), when({ day: event.day, at: event.created }, ta)],
          [t("Customer", "வாடிக்கையாளர்"), data.customers[p.customer]?.name || p.customer, "text"],
          [t("Site", "இடம்"), p.site, "text"],
        ]}
      />
      <Items {...{ lines, t, ta }} />
      <Facts
        rows={[
          travelFee > 0 && [t("Travel", "பயணம்"), rupees(travelFee)],
          p.delivery > 0 && [t("Delivery", "போக்குவரத்து"), rupees(p.delivery)],
          p.tax > 0 && [t("Tax", "வரி"), rupees(p.tax)],
          [t("Total", "மொத்தம்"), rupees(total), "strong"],
          [t("Paid", "செலுத்தியது"), rupees(cash)],
          [t("Balance due", "நிலுவை"), rupees(due), "strong"],
          p.digital > 0 && [
            `${t("Of this, being verified", "இதில் சரிபார்ப்பில் உள்ளது")} (${ta ? optionsTa[p.digitalMode] : p.digitalMode})`,
            rupees(p.digital),
          ],
          due > (p.digital || 0) && [t("Due date", "கெடு தேதி"), dateText(p.dueDate, ta)],
        ]}
      />
    </PaperModal>
  );
}

// A payment that waits on this phone already has its number, so its receipt can be printed.
function unsentReceipts(event) {
  const { p } = event,
    receipt = (id, serial, amount, mode) => ({
      id, serial, amount, mode, unsent: true, verified: mode === "Cash", allocations: {}, available: 0,
      customer: p.customer, book: p.book, bankRef: mode === "Cash" ? "" : p.bankRef,
      collector: event.uid, day: event.day, at: event.created, target: "",
    });
  return event.type === "receipt"
    ? [receipt(event.id, p.serial, p.amount, p.mode)]
    : [
        p.paid > 0 && receipt(event.id, p.serial, p.paid, "Cash"),
        p.digital > 0 && receipt(event.id + "-bank", p.digitalSerial, p.digital, p.digitalMode),
      ].filter(Boolean);
}
// Stays on the page after a bill or a payment is saved, until it is printed or closed.
export function SavedPanel({ saved, data, queue, actor, t, ta, act, onClose }) {
  const box = useRef(),
    bill = data.loads[saved.load],
    event = queue.find((e) => e.id === saved.id),
    receipts = bill
      ? []
      : event && event.state !== "rejected"
        ? unsentReceipts(event)
        : [saved.id, saved.id + "-bank"].map((id) => data.receipts[id]).filter(Boolean);
  useEffect(() => {
    box.current.scrollIntoView({ block: "center" });
    // After the form has closed, Enter prints.
    const timer = setTimeout(() => box.current?.querySelector(".print-now")?.focus({ preventScroll: true }), 50);
    return () => clearTimeout(timer);
  }, [saved]);
  const slip = !bill && event && event.state !== "rejected" && ["sale", "jcb"].includes(event.type);
  const button = (id, label, modal, row) => (
    <button key={id} className={"button print-now " + (slip && id !== "slip" ? "secondary" : "primary")} onClick={() => act(modal, { row, table: "receipts", auto: true })}>
      <Printer size={24} />
      {label}
    </button>
  );
  return (
    <section className="saved-panel" ref={box} role="status">
      <p>
        <Check size={18} />
        <span>{saved.text}</span>
        <button className="icon-button" onClick={onClose} aria-label={t("Close", "மூடு")}>
          <X size={18} />
        </button>
      </p>
      {bill && !bill.cancelled && button("bill", t("Print", "அச்சிடு"), "print", bill)}
      {slip && button("slip", t("Print provisional slip", "தற்காலிக சீட்டை அச்சிடு"), "slip", event)}
      {receipts.map((r) =>
        button(
          r.id,
          receipts.length > 1
            ? `${t("Print receipt", "ரசீதை அச்சிடு")} ${r.book}-${r.serial}`
            : saved.load
              ? t("Print receipt", "ரசீதை அச்சிடு")
              : t("Print", "அச்சிடு"),
          "statement",
          r,
        ),
      )}
      {maySend(actor) && bill && <SendBill {...{ bill: billOf(data, bill), act, t, ta }} />}
      {maySend(actor) && !saved.load && data.receipts[saved.id] && (
        <SendButton {...{ act, t, ta }} ask={{ kind: "paid", ref: saved.id }} />
      )}
      {saved.load && !bill && event && (
        <small>{t("The bill can be printed after it is sent and has a number.", "பில் அனுப்பப்பட்டு எண் கிடைத்ததும் அச்சிடலாம்.")}</small>
      )}
    </section>
  );
}

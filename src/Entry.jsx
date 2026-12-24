import React, { useEffect, useRef, useState } from "react";
import { X, Check, ArrowRight } from "lucide-react";
import { businessDay, roles } from "../functions/ledger.js";
import {
  billMoney,
  billTotal,
  closingDay,
  daysFrom,
  deliveryFor,
  findCustomer,
  unverified,
} from "./bills.js";
import { forms, labels, optionsTa, choices, typedChoices } from "./forms.js";
import { say } from "./messages.js";
import { submit, nextReceipt, hasSms } from "./store.js";
export const rupees = (v) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: v % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format((v || 0) / 100);
export function Modal({ title, children, onClose, wide = false }) {
  const ref = useRef();
  useEffect(() => {
    const dlg = ref.current;
    dlg.showModal();
    return () => dlg.close();
  }, []);
  return (
    <dialog
      className={"modal " + (wide ? "wide" : "")}
      ref={ref}
      onCancel={onClose}
    >
      <div className="modal-title">
        <h2>{title}</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close"
          onClick={onClose}
        >
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Entry({
  action,
  initial,
  data,
  workspace,
  actor,
  ta,
  onClose,
  onSaved,
}) {
  const [title, spec] = forms[action];
  const fields = hasSms ? spec : spec.filter((f) => f.key !== "sms");
  const t = (en, tm) => (ta ? tm : en);
  const [values, setValues] = useState(() => {
    const v = { ...initial };
    for (const field of fields) {
      if (v[field.key] != null) continue;
      const { key, kind, source, optional } = field;
      if (kind === "select" && !optional)
        v[key] = field.blank ? "" : choices(source, data, actor, v)[0]?.[0] || "";
      else if (kind === "date" && !optional) v[key] = businessDay();
      else if (kind === "check") v[key] = false;
      else v[key] = "";
    }
    if (action === "sale") {
      v.unit = data.stock[v.material]?.unit || "unit";
      v.rate = (data.stock[v.material]?.rate ?? 0) / 100;
      v.quantity = "1";
      v.load ||= "L-" + crypto.randomUUID();
      v.dueDate = daysFrom(data.settings.shop?.payDays ?? 7);
    }
    if (action === "book" && !initial?.collector) {
      v.collector = actor.uid;
      v.forDevice = actor.device;
    }
    if (v.book && v.serial === "")
      v.serial = (data.books[v.book]?.last || 0) + 1;
    if (action === "policy") {
      const { newLimit = 0, payDays = 7, ...shop } = data.settings.shop || {};
      Object.assign(v, shop, { newLimit: newLimit / 100, payDays });
    }
    if (action === "jcb")
      Object.assign(v, { breaks: 0, travelMinutes: 0, distance: 0 });
    return v;
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [file, setFile] = useState(null);
  function update(key, value) {
    setValues((v) => {
      const next = { ...v, [key]: value };
      if (key === "material" && action === "returnStock") next.load = "";
      if (key === "ref" && action === "reverseReceipt")
        next.closedShort = next.closedExtra = "";
      if (key === "material" && action === "sale") {
        next.unit = data.stock[value]?.unit || v.unit;
        next.rate = (data.stock[value]?.rate ?? 0) / 100;
      }
      if (action === "sale") {
        // "Paid in full" keeps that box at the rest of the bill until someone types in it.
        if (key === next.full) next.full = "";
        if (next.full) {
          const other = Number(next[next.full === "paid" ? "digital" : "paid"] || 0);
          next[next.full] = String(Math.max(0, billTotal(next) - Math.round(other * 100)) / 100);
        }
        // The owner agreed to the amount on the screen, so any change asks again.
        if (key !== "approve") next.approve = false;
      }
      if (key === "kind" && "subject" in v) next.subject = "";
      if (key === "collector") next.forDevice = "";
      if (key === "book") next.serial = (data.books[value]?.last || 0) + 1;
      if (key === "customer") {
        next.target = "";
        next.reserve = "";
      }
      return next;
    });
  }
  // The three buttons under the bill total.
  const payBy = (way) =>
    setValues((v) => {
      const full = String(billTotal(v) / 100),
        settled = Number(v.paid || 0) + Number(v.digital || 0) >= Number(full);
      if (way !== "later")
        return { ...v, paid: "", digital: "", [way]: full, full: way, payLater: false, approve: false };
      return { ...v, ...(settled && { paid: "", digital: "" }), full: "", payLater: true, approve: false };
    });
  const bill = action === "sale" ? billMoney(values, data) : null,
    credit = bill?.unpaid > 0 && values.payLater,
    // Someone other than the owner sends the bill to the owner's phone.
    asks = credit && bill.needsOwner && actor.role !== "owner",
    load = action === "trip" && data.loads[values.load],
    delivery = load ? deliveryFor(data, load) : "clear",
    late = action === "count" && closingDay(data) < businessDay();
  const [more, setMore] = useState(false);
  const auto =
    action === "receipt" || (action === "sale" && bill.cash + bill.digital > 0);
  const nextSlips = () => {
    const first = nextReceipt(workspace, values.book);
    if (first == null) return t("Book full", "புத்தகம் முடிந்தது");
    const both = bill?.cash > 0 && bill.digital > 0;
    return [first, both && first + 1].filter(Boolean).map((n) => values.book + "-" + n).join(", ");
  };
  const advanced = (f) =>
    (action === "sale" || action === "receipt") &&
    (f.optional || (action === "sale" && f.key === "load")) &&
    !f.pay &&
    !(f.key === "invoiceDoc" && data.settings.shop?.requireInvoice);
  async function save(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const p =
        action === "renameCustomer" ? { customer: initial.customer } : {};
      for (const field of fields) {
        if (
          (field.show && !field.show(values, data)) ||
          (auto && field.key === "serial")
        )
          continue;
        const { key, kind } = field,
          val = values[key];
        if (field.optional && (val === "" || val == null)) continue;
        if (["money", "quantity", "number"].includes(kind)) {
          const n = Number(val);
          if (!Number.isFinite(n) || n < 0)
            throw Error("Check " + labels[key][0]);
          p[key] =
            kind === "money"
              ? Math.round(n * 100)
              : kind === "quantity"
                ? Math.round(n * 1000)
                : n;
        } else p[key] = kind === "check" ? !!val : String(val ?? "").trim();
      }
      // "Outside driver" and "Add new supplier" are sent as the name typed for them.
      for (const key of ["driver", "supplier", "subject"])
        if (typedChoices.includes(p[key])) delete p[key];
      if (action === "sale") {
        if (!p.customer) throw Error(t("Enter the customer’s name", "வாடிக்கையாளர் பெயரை உள்ளிடவும்"));
        const match = findCustomer(data, p.customer);
        if (match) p.customer = match.id;
        else p.newCustomer = true;
        if (bill.cash + bill.digital > bill.total) throw Error("Payment exceeds bill");
        if (bill.unpaid && !values.payLater && !values.reserve)
          throw Error("Enter the payment or choose Pay later");
        p.dueDate ||= values.dueDate;
        if (credit) p.payLater = true;
        if (values.approve) p.approve = true;
      }
      let evidence = null;
      if (file) {
        if (file.size > 262144) throw Error("Choose a file up to 256 KB");
        const url = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        evidence = {
          filename: file.name,
          mime: file.type,
          base64: url.split(",")[1],
        };
      }
      const result = await submit(
        action,
        p,
        // The drawer is counted and closed for the oldest open day. A correction belongs to
        // the shop's latest day while that is still open.
        [
          ["close", "count"].includes(action) && closingDay(data),
          ["submitDevice", "cancelBill", "reverseReceipt"].includes(action) &&
            data.settings.activeDay?.day,
        ].find((day) => day && data.days[day]?.status !== "final") || businessDay(),
        evidence,
      );
      onSaved(result);
      onClose();
    } catch (e) {
      setError(say(e.message, ta));
    } finally {
      setBusy(false);
    }
  }
  const drawField = (f) => {
    const { key, kind } = f,
      ls = f.label || labels[key],
      list = f.source ? choices(f.source, data, actor, values, ta) : [];
    return (
      <label
        className={kind === "check" ? "check-field" : ""}
        key={key}
      >
        <span>
          {ls?.[ta ? 1 : 0] || key}
          {f.optional ? " · " + t("optional", "விருப்பம்") : ""}
        </span>
        {kind === "select" ? (
          <select
            required={!f.optional}
            value={values[key] ?? ""}
            onChange={(e) => update(key, e.target.value)}
          >
            <option value="">{t("Select", "தேர்ந்தெடு")}</option>
            {list.map(([id, label]) => (
              <option key={id} value={id}>
                {ta ? optionsTa[label] || label : label}
              </option>
            ))}
          </select>
        ) : kind === "check" ? (
          <input
            type="checkbox"
            checked={!!values[key]}
            onChange={(e) => update(key, e.target.checked)}
          />
        ) : (
          <>
            <input
              type={
                ["money", "number", "quantity"].includes(kind)
                  ? "number"
                  : kind === "date"
                    ? "date"
                    : "text"
              }
              min={
                ["number", "money", "quantity"].includes(kind)
                  ? 0
                  : key === "dueDate"
                    ? businessDay()
                    : undefined
              }
              step={
                kind === "money"
                  ? ".01"
                  : kind === "quantity"
                    ? ".001"
                    : kind === "number"
                      ? "any"
                      : undefined
              }
              required={!f.optional}
              inputMode={key === "phone" ? "tel" : undefined}
              maxLength={
                key === "reason" || key === "note" ? 500 : 120
              }
              placeholder={key === "customer" && kind === "combo" ? t("Type a name or choose a saved customer", "பெயரை உள்ளிடவும் அல்லது தேர்ந்தெடுக்கவும்") : undefined}
              list={kind === "combo" ? "list-" + key : undefined}
              value={values[key] ?? ""}
              onChange={(e) => update(key, e.target.value)}
            />
            {kind === "combo" && (
              <datalist id={"list-" + key}>
                {list.map(([id, label]) => (
                  <option key={id} value={key === "customer" ? label : id} />
                ))}
              </datalist>
            )}
          </>
        )}
      </label>
    );
  };
  const shown = fields.filter(
    (f) =>
      (!f.show || f.show(values, data)) &&
      (!auto ||
        (f.key !== "serial" &&
          !(f.key === "book" && choices("myBooks", data, actor).length === 1))) &&
      (more || !advanced(f)),
  );
  const payButton = (way, label) => (
    <button
      className="button secondary"
      type="button"
      disabled={!bill.total}
      aria-pressed={way === "later" ? !!values.payLater : values.full === way}
      onClick={() => payBy(way)}
    >
      {label}
    </button>
  );
  return (
    <Modal title={title[ta ? 1 : 0]} onClose={onClose}>
      <form onSubmit={save}>
        <div className="form-body">
          {action === "close" && (
            <p className="callout">
              {t(
                "Finalising locks the signed cash count. Record a reason for any outstanding slips, devices, or difference.",
                "இறுதி பண எண்ணிக்கை பூட்டப்படும். நிலுவை சீட்டு, சாதனம் அல்லது பண வித்தியாசத்திற்கு காரணம் எழுதவும்.",
              )}
            </p>
          )}
          {action === "cancelBill" && (
            <p className="callout">
              {t(
                "The customer will no longer owe for this bill. Money already paid on it stays as their advance.",
                "வாடிக்கையாளர் இந்த பில்லுக்குப் பணம் தர வேண்டியதில்லை. ஏற்கெனவே செலுத்திய பணம் அவரது முன்பணமாக இருக்கும்.",
              )}
            </p>
          )}
          {action === "reverseReceipt" && (
            <p className="callout">
              {t(
                "The amount goes back to the customer’s dues. Then record the correct payment as a new receipt.",
                "தொகை வாடிக்கையாளர் நிலுவையில் மீண்டும் சேரும். பிறகு சரியான தொகையைப் புதிய ரசீதாகப் பதிவு செய்யவும்.",
              )}
            </p>
          )}
          {action === "submitDevice" && (
            <p>
              {t(
                "Confirm all paper slips and offline entries from this device have been entered.",
                "இந்த சாதனத்தில் அனைத்து சீட்டுகளும் பதிவாகியுள்ளதை உறுதி செய்யவும்.",
              )}
            </p>
          )}
          {["sale", "jcb"].includes(action) && !values.bill && <p className="receipt-number">{t("Bill number assigned when posted", "பதிவானதும் பில் எண் வழங்கப்படும்")}</p>}
          {auto && (
            <p className="receipt-number">
              {t("Next receipt", "அடுத்த ரசீது")}{" "}
              <strong>
                {values.book
                  ? nextSlips()
                  : t("Assign a slip book", "ரசீது புத்தகம் ஒதுக்கவும்")}
              </strong>
            </p>
          )}
          {late && (
            <p className="callout">
              {t(
                "Count all the cash in the drawer now. The app takes out the cash of the later days.",
                "கல்லாவில் இப்போது உள்ள முழுப் பணத்தையும் எண்ணவும். அடுத்த நாட்களின் பணத்தை ஆப் கழித்துக்கொள்ளும்.",
              )}
            </p>
          )}
          {action === "allowDelivery" && (
            <p className="callout">
              {t(
                "The goods can leave before the UPI or bank money is verified. The credit limit does not change.",
                "யூபிஐ / வங்கிப் பணம் சரிபார்க்கும் முன்பே சரக்கை அனுப்பலாம். கடன் வரம்பு மாறாது.",
              )}
            </p>
          )}
          <div className="form-grid">{shown.filter((f) => !f.pay).map(drawField)}</div>
          {delivery !== "clear" && <PaymentMark state={delivery} t={t} />}
          {["sale", "receipt"].includes(action) && (
            <button
              type="button"
              className="more-fields"
              aria-expanded={more}
              onClick={() => setMore(!more)}
            >
              {more
                ? t("Fewer details", "குறைந்த விவரங்கள்")
                : t("More details", "மேலும் விவரங்கள்")}
            </button>
          )}
          {action === "sale" && (
            <div className="bill-total">
              <span>{t("Bill total", "பில் மொத்தம்")} <b>{rupees(bill.total)}</b></span>
              <div className="pay-ways">
                {payButton("paid", t("Paid in full · Cash", "முழு ரொக்கப் பணம்"))}
                {payButton("digital", t("Paid in full · UPI", "முழுப் பணம் · யூபிஐ"))}
                {payButton("later", t("Pay later", "பிறகு செலுத்துவார்"))}
              </div>
            </div>
          )}
          {action === "sale" && (
            <>
              <div className="form-grid">{shown.filter((f) => f.pay).map(drawField)}</div>
              <BillNotes {...{ bill, credit, asks, actor, values, update, t, ta }} />
            </>
          )}
          {(action !== "sale" || more) &&
            ["sale", "trip", "deliver", "opening", "jcb"].includes(action) && (
              <label className="attachment">
                {t(
                  "Supporting document (optional, up to 256 KB)",
                  "ஆவணம் (விருப்பம், 256 KB)",
                )}
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg"
                  onChange={(e) => setFile(e.target.files[0])}
                />
              </label>
            )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
        </div>
        <div className="modal-foot">
          <button type="button" className="button secondary" onClick={onClose}>
            {t("Cancel", "ரத்து")}
          </button>
          <button disabled={busy} className="button primary">
            {busy
              ? t("Saving…", "பதிவாகிறது…")
              : asks
                ? t("Send for approval", "ஒப்புதலுக்கு அனுப்பு")
                : t("Save entry", "சேமி")}
            <Check size={16} />
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Badge({ value, ta }) {
  const map = {
    Paid: "செலுத்தப்பட்டது",
    Partial: "பகுதி வரவு",
    Due: "நிலுவை",
    Delivered: "விநியோகம்",
    Dispatched: "வழியில்",
    Returned: "திரும்பியது",
    Reversed: "ரத்து",
    Verified: "சரிபார்த்தது",
    Pending: "காத்திருப்பு",
    Open: "திறந்துள்ளது",
    Final: "முடிந்தது",
    Provisional: "தற்காலிகம்",
    "Not verified": "சரிபார்க்கவில்லை",
    "Do not deliver": "விநியோகிக்க வேண்டாம்",
    "May deliver": "விநியோகிக்கலாம்",
    Waiting: "காத்திருக்கிறது",
    Approved: "ஏற்கப்பட்டது",
    Refused: "மறுக்கப்பட்டது",
  };
  return (
    <span className={"badge b-" + String(value).toLowerCase().replaceAll(" ", "-")}>
      <i />
      {ta ? map[value] || optionsTa[value] || value : value}
    </span>
  );
}
// What the owner or deputy can do with bank money that is not verified.
export function PaymentActions({ receipt, load, state, waiting, actor, t, ta, act }) {
  const owner = actor.role === "owner";
  return (
    <div className="row-actions">
      {receipt && (
        <button onClick={() => act("verify", { initial: { ref: receipt.id, bankRef: receipt.bankRef } })}>
          {t("Verify", "சரிபார்")}
        </button>
      )}
      {receipt && owner && !waiting && (
        <button
          onClick={() =>
            act("reverseReceipt", {
              initial: { ref: receipt.id, reason: t("Money not received", "பணம் வரவில்லை") },
            })
          }
        >
          {t("Not received", "வரவில்லை")}
        </button>
      )}
      {owner && state !== "clear" && (
        <button onClick={() => act("allowDelivery", { initial: { ref: load.id, dueDate: load.dueDate } })}>
          {forms.allowDelivery[0][ta ? 1 : 0]}
        </button>
      )}
    </div>
  );
}
const PaymentMark = ({ state, t }) =>
  state === "hold" ? (
    <p className="void-mark">
      {t("Payment not verified. Do not deliver yet", "பணம் சரிபார்க்கப்படவில்லை. இன்னும் விநியோகிக்க வேண்டாம்")}
    </p>
  ) : (
    <p className="callout">
      {t(
        "Payment not verified. Delivery is allowed because the customer’s credit limit covers it.",
        "பணம் சரிபார்க்கப்படவில்லை. வாடிக்கையாளரின் கடன் வரம்புக்குள் இருப்பதால் விநியோகிக்கலாம்.",
      )}
    </p>
  );
// Says what happens to the money that is not in the drawer yet.
function BillNotes({ bill, credit, asks, actor, values, update, t, ta }) {
  const { unpaid, digital, advance, needsOwner } = bill,
    unpaidText = rupees(unpaid);
  const why = bill.credit.approved
    ? t("An earlier approved bill is still unpaid.", "முன்பு ஒப்புதல் பெற்ற பில் இன்னும் செலுத்தப்படவில்லை.")
    : bill.credit.overdue
      ? t("The customer has an overdue bill.", "வாடிக்கையாளருக்குக் கெடு தாண்டிய பில் உள்ளது.")
      : t("This is above the credit limit.", "இது கடன் வரம்பை விட அதிகம்.");
  return (
    <div role="status">
      {advance > 0 && (
        <p className="pay-note">
          {t("Paid from the customer’s advance:", "வாடிக்கையாளர் முன்பணத்தில் இருந்து:")} <b>{rupees(advance)}</b>
        </p>
      )}
      {digital > 0 && (
        <p className="callout">
          <b>{rupees(digital)}</b>{" "}
          {t("stays “Not verified” until the owner or deputy checks it.", "உரிமையாளர் அல்லது துணைப் பொறுப்பாளர் பார்க்கும் வரை “சரிபார்க்கவில்லை” என இருக்கும்.")}{" "}
          {bill.holdsDelivery && t("Do not deliver yet.", "இன்னும் விநியோகிக்க வேண்டாம்.")}
        </p>
      )}
      {unpaid > 0 && !credit && (
        <p className="pay-note">
          {t("Not paid yet:", "இன்னும் செலுத்தாதது:")} <b>{unpaidText}</b>
        </p>
      )}
      {credit && (
        <p className="callout">
          {t("To pay later:", "பிறகு செலுத்த வேண்டியது:")} <b>{unpaidText}</b>.{" "}
          {!needsOwner
            ? t("Within the credit limit.", "கடன் வரம்புக்குள் உள்ளது.")
            : why}
          {asks && (
            <>
              {" "}
              {t(
                "The owner must approve this bill. Do not deliver yet. Money taken now is recorded at once.",
                "உரிமையாளர் இந்த பில்லை ஏற்க வேண்டும். இன்னும் விநியோகிக்க வேண்டாம். இப்போது பெற்ற பணம் உடனே பதிவாகும்.",
              )}
              {!navigator.onLine &&
                " " +
                  t(
                    "No signal: the request waits on this phone and is sent later.",
                    "இணைப்பு இல்லை: கோரிக்கை இந்த போனில் காத்திருந்து பிறகு அனுப்பப்படும்.",
                  )}
            </>
          )}
        </p>
      )}
      {credit && needsOwner && actor.role === "owner" && (
        <label className="approve-field">
          <input
            type="checkbox"
            required
            checked={!!values.approve}
            onChange={(e) => update("approve", e.target.checked)}
          />
          {ta
            ? `இந்த பில்லுக்கு ${unpaidText} கடனை ஏற்கிறேன்`
            : `I approve ${unpaidText} on credit for this bill`}
        </label>
      )}
    </div>
  );
}
// Contact details come from the private settings file, so they stay out of git.
const shopAddress = (import.meta.env.VITE_SHOP_ADDRESS || "").split("\n").filter(Boolean),
  shopPhone = import.meta.env.VITE_SHOP_PHONE || "",
  shopGstin = import.meta.env.VITE_SHOP_GSTIN || "";
export function PrintBill({ row, data, ta, actor, act, onClose, onCancelBill }) {
  const t = (a, b) => (ta ? b : a);
  const lines = Object.values(data.loads).filter(x => x.bill === row.bill && x.customer === row.customer);
  const total = lines.reduce((sum, x) => sum + x.total, 0);
  const due = lines.reduce((sum, x) => sum + x.due, 0);
  const checks = lines.map((x) => deliveryFor(data, x)),
    state = ["hold", "warn"].find((x) => checks.includes(x)),
    held = lines[checks.indexOf(state)];
  // Bank money on this bill that nobody has found in the bank yet.
  const pending = unverified(data).filter((r) => !row.cancelled && lines.some((x) => x.id === r.target)),
    checking = Math.min(due, pending.reduce((sum, r) => sum + r.amount, 0));
  const travel = lines.reduce((sum, line) => sum + (line.travelFee || 0), 0);
  const delivery = lines.reduce((sum, line) => sum + (line.delivery || 0), 0);
  const tax = lines.reduce((sum, line) => sum + (line.tax || 0), 0);
  const date = new Intl.DateTimeFormat(ta ? "ta-IN" : "en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(new Date(row.day));
  return (
    <Modal title={t("Bill copy", "பில் நகல்")} onClose={onClose} wide>
      <article className="print-bill invoice-sheet">
        <header className="invoice-head">
          <div className="invoice-seller">
            <img src="/visagam-logo.png" alt="Visagam Building Materials" />
            {(shopAddress.length > 0 || shopPhone || shopGstin) && (
              <address>
                {shopAddress.map((line) => <div key={line}>{line}</div>)}
                {shopPhone && <div>{t("Phone", "தொலைபேசி")} {shopPhone}</div>}
                {shopGstin && <div>GSTIN {shopGstin}</div>}
              </address>
            )}
          </div>
          <div><small>{t("Sales bill", "விற்பனை பில்")}</small>
            <h2>{t("Bill copy", "பில் நகல்")} · {row.bill}</h2>
            <time>{date}</time>
          </div>
        </header>
        {row.cancelled && <p className="void-mark">{t("CANCELLED", "ரத்து செய்யப்பட்டது")}</p>}
        {state && <PaymentMark state={state} t={t} />}
        {(state || pending.length > 0) && roles.verify.includes(actor.role) && (
          <PaymentActions {...{ receipt: pending[0], load: held, state: state || "clear", actor, t, ta, act }} />
        )}
        <section className="invoice-customer"><small>{t("Billed to", "வாடிக்கையாளர்")}</small>
          <strong>{data.customers[row.customer]?.name || row.customer}</strong>
        </section>
        <table className="invoice-items">
          <thead><tr><th>{t("Material / site", "பொருள் / இடம்")}</th><th>{t("Qty", "அளவு")}</th><th>{t("Rate", "விலை")}</th><th>{t("Amount", "தொகை")}</th></tr></thead>
          <tbody>{lines.map(line => <tr key={line.id}>
            <td><strong>{line.material}</strong><small>{line.site}</small></td>
            <td>{line.working ? line.working + " min" : line.quantity == null ? "—" : line.quantity / 1000 + " " + line.unit}</td><td>{line.rate == null ? "—" : rupees(line.rate) + (line.working ? "/h" : "")}</td>
            <td>{rupees(line.total - (line.travelFee || 0) - (line.delivery || 0) - (line.tax || 0))}</td>
          </tr>)}</tbody>
        </table>
        <dl className="invoice-totals">
          {travel > 0 && <div><dt>{t("Travel", "பயணம்")}</dt><dd>{rupees(travel)}</dd></div>}
          {delivery > 0 && <div><dt>{t("Delivery", "போக்குவரத்து")}</dt><dd>{rupees(delivery)}</dd></div>}
          {tax > 0 && <div><dt>{t("Tax", "வரி")}</dt><dd>{rupees(tax)}</dd></div>}
          <div><dt>{t("Bill total", "மொத்தம்")}</dt><dd>{rupees(total)}</dd></div>
          <div><dt>{t("Paid", "செலுத்தியது")}</dt><dd>{rupees(row.cancelled ? 0 : total - due)}</dd></div>
          <div className="invoice-due"><dt>{t("Balance due", "நிலுவை")}</dt><dd>{rupees(due)}</dd></div>
          {checking > 0 && <div><dt>{t("Of this, being verified", "இதில் சரிபார்ப்பில் உள்ளது")} ({[...new Set(pending.map((r) => ta ? optionsTa[r.mode] : r.mode))].join(", ")})</dt><dd>{rupees(checking)}</dd></div>}
        </dl>
      </article>
      <div className="modal-foot">
        {onCancelBill && !row.cancelled && (
          <button className="button secondary" onClick={onCancelBill}>
            {t("Cancel bill", "பில்லை ரத்து செய்")}
          </button>
        )}
        <button className="button primary" onClick={() => window.print()}>
          {t("Print / Save PDF", "அச்சிடு / PDF சேமி")}
          <ArrowRight size={16} />
        </button>
      </div>
    </Modal>
  );
}

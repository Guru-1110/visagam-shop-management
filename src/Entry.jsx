import React, { useEffect, useRef, useState } from "react";
import { X, Check, Plus } from "lucide-react";
import { businessDay, deliveryStop, itemAmount, maxItems, printSizes } from "../functions/ledger.js";
import {
  billMoney,
  billTotal,
  closingDay,
  daysFrom,
  deliveryFor,
  findCustomer,
  rupees,
  typedItem,
  usedNumber,
} from "./bills.js";
import { forms, itemFields, labels, optionsTa, choices, typedChoices } from "./forms.js";
import { say, sayError, told } from "./messages.js";
import { dateLabel } from "./names.js";
import { submit, nextReceipt, hasSms } from "./store.js";
export { rupees };
const newLoad = () => "L-" + crypto.randomUUID();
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
          aria-label={document.documentElement.lang === "ta" ? "மூடு" : "Close"}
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
      v.added = [];
    }
    if (["sale", "jcb"].includes(action)) {
      v.load ||= newLoad();
      v.dueDate = daysFrom(data.settings.shop?.payDays ?? 7);
    }
    if (action === "book" && !initial?.collector) {
      v.collector = actor.uid;
      v.forDevice = actor.device;
    }
    if (v.book && v.serial === "")
      v.serial = (data.books[v.book]?.last || 0) + 1;
    if (action === "policy") {
      const { newLimit = 0, payDays = 7, printSize = printSizes[0], ...shop } = data.settings.shop || {};
      Object.assign(v, { holdDelivery: true }, shop, { newLimit: newLimit / 100, payDays, printSize });
    }
    if (action === "jcb")
      Object.assign(v, { breaks: 0, travelMinutes: 0, distance: 0 });
    return v;
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [file, setFile] = useState(null);
  // The registered unit and price come with the material.
  const priced = (item, material) => ({
    ...item,
    material,
    unit: data.stock[material]?.unit || item.unit,
    rate: (data.stock[material]?.rate ?? 0) / 100,
  });
  // Every change on a bill can change its total.
  function settle(next, key) {
    // "Paid in full" keeps that box at the rest of the bill until someone types in it.
    if (key === next.full) next.full = "";
    if (next.full) {
      const other = Number(next[next.full === "paid" ? "digital" : "paid"] || 0);
      next[next.full] = String(Math.max(0, billTotal(next) - Math.round(other * 100)) / 100);
    }
    // The owner agreed to the amount on the screen, so any change asks again.
    if (key !== "approve") next.approve = false;
    return next;
  }
  const billItem = (v) => Object.fromEntries([...itemFields, "load"].map((k) => [k, v[k]]));
  // The first item is part of the form's own values. "added" holds the others.
  const changeItems = (change) =>
    setValues((v) => {
      const [first, ...added] = change([billItem(v), ...v.added]);
      return settle({ ...v, ...first, added });
    });
  const updateItem = (i, key, value) =>
    changeItems((items) =>
      items.map((x, n) =>
        n !== i ? x : key === "material" ? priced(x, value) : { ...x, [key]: value },
      ),
    );
  function update(key, value) {
    setValues((v) => {
      const next = { ...v, [key]: value };
      if (key === "material" && action === "returnStock") next.load = "";
      if (key === "ref" && action === "reverseReceipt")
        next.closedShort = next.closedExtra = "";
      // Editing a saved customer starts from what is saved, so nothing else changes by mistake.
      const known = key === "customer" && action === "customer" && findCustomer(data, value);
      if (known)
        Object.assign(next, {
          limit: known.limit / 100, phone: known.phone || "", lang: known.lang || v.lang, sms: !!known.sms,
        });
      // A bill can have several items, so the load decides which material goes.
      if (key === "load" && action === "trip")
        next.material = data.loads[value]?.material || v.material;
      if (key === "kind" && "subject" in v) next.subject = "";
      if (key === "collector") next.forDevice = "";
      if (key === "book") next.serial = (data.books[value]?.last || 0) + 1;
      if (key === "customer") {
        next.target = "";
        next.reserve = "";
      }
      return ["sale", "jcb"].includes(action) ? settle(next, key) : next;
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
  const bill = ["sale", "jcb"].includes(action) ? billMoney(values, data) : null,
    credit = bill?.unpaid > 0 && values.payLater,
    // Someone other than the owner sends the bill to the owner's phone.
    asks = credit && bill.needsOwner && actor.role !== "owner",
    load = action === "trip" && data.loads[values.load],
    delivery = load ? deliveryFor(data, load) : "clear",
    late = action === "count" && closingDay(data) < businessDay();
  const [more, setMore] = useState(false);
  const auto =
    action === "receipt" || bill?.cash + bill?.digital > 0;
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
    !f.always &&
    !(f.key === "invoiceDoc" && data.settings.shop?.requireInvoice);
  async function save(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const p =
        action === "renameCustomer" ? { customer: initial.customer } : {};
      const toEntry = ({ key, kind }, val) => {
        if (["money", "quantity", "number"].includes(kind)) {
          const n = Number(val);
          if (!Number.isFinite(n) || n < 0)
            throw told(t("Check: " + labels[key][0], "சரிபார்க்கவும்: " + labels[key][1]));
          return kind === "money"
            ? Math.round(n * 100)
            : kind === "quantity"
              ? Math.round(n * 1000)
              : n;
        }
        return kind === "check" ? !!val : String(val ?? "").trim();
      };
      for (const field of fields) {
        if (
          (field.show && !field.show(values, data)) ||
          (auto && field.key === "serial")
        )
          continue;
        const val = values[field.key];
        if (field.optional && (val === "" || val == null)) continue;
        p[field.key] = toEntry(field, val);
      }
      // One item is sent as it always was. Several are sent together, in one entry.
      if (values.added?.length) {
        for (const key of [...itemFields, "load"]) delete p[key];
        p.items = [billItem(values), ...values.added].map((x) => ({
          load: x.load,
          ...Object.fromEntries(perItem.map((f) => [f.key, toEntry(f, x[f.key])])),
        }));
      }
      // "Outside driver" and "Add new supplier" are sent as the name typed for them.
      for (const key of ["driver", "supplier", "subject"])
        if (typedChoices.includes(p[key])) delete p[key];
      if (action === "sale") {
        if (!p.customer) throw Error("Enter the customer’s name");
        const match = findCustomer(data, p.customer);
        if (match) p.customer = match.id;
        else p.newCustomer = true;
      }
      if (action === "jcb") p.load = values.load;
      if (bill) {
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
      setError(sayError(e, ta));
    } finally {
      setBusy(false);
    }
  }
  const drawField = (f, item, i) => {
    const { key, kind } = f,
      ls = f.label || labels[key],
      from = item || values,
      change = (value) => (item ? updateItem(i, key, value) : update(key, value)),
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
            value={from[key] ?? ""}
            onChange={(e) => change(e.target.value)}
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
              list={kind === "combo" ? "list-" + key + (i || "") : undefined}
              value={from[key] ?? ""}
              onChange={(e) => change(e.target.value)}
            />
            {kind === "combo" && (
              <datalist id={"list-" + key + (i || "")}>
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
      (more || !advanced(f)) &&
      // The app numbers the loads itself when there are several.
      !(f.key === "load" && values.added?.length),
  );
  const perItem = action === "sale" ? fields.filter((f) => itemFields.includes(f.key)) : [],
    items = action === "sale" ? [billItem(values), ...values.added] : [],
    several = items.length > 1;
  const itemList = (
    <div className="bill-items">
      {items.map((item, i) => (
        <fieldset key={item.load} className={several ? "bill-item" : undefined}>
          {several && (
            <legend>
              {t("Item", "பொருள்")} {i + 1}
            </legend>
          )}
          <div className="form-grid">{perItem.map((f) => drawField(f, item, i))}</div>
          <p className="item-amount">
            <span>{t("Item amount", "பொருளின் தொகை")} <b>{rupees(itemAmount(typedItem(item)))}</b></span>
            {several && (
              <button
                type="button"
                className="text-btn"
                aria-label={t("Remove item", "பொருளை நீக்கு") + " " + (i + 1)}
                onClick={() => changeItems((all) => all.filter((_, n) => n !== i))}
              >
                {t("Remove", "நீக்கு")}
              </button>
            )}
          </p>
        </fieldset>
      ))}
      {items.length < maxItems && (
        <button
          type="button"
          className="button secondary add-item"
          onClick={() =>
            changeItems((all) => [
              ...all,
              { material: "", unit: "", quantity: "1", rate: "", load: newLoad() },
            ])
          }
        >
          <Plus size={16} />
          {t("Add item", "பொருள் சேர்")}
        </button>
      )}
    </div>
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
          {action === "sale" && (
            <>
              <div className="form-grid">
                {shown.filter((f) => ["customer", "site"].includes(f.key)).map((f) => drawField(f))}
              </div>
              {itemList}
            </>
          )}
          <div className="form-grid">
            {shown
              .filter((f) => !f.pay && !(action === "sale" && ["customer", "site", ...itemFields].includes(f.key)))
              .map((f) => drawField(f))}
          </div>
          {delivery !== "clear" && <PaymentMark state={delivery} t={t} ta={ta} />}
          {action === "receipt" && values.mode !== "Cash" && (
            <>
              <UsedNumber found={usedNumber(data, workspace.queue, values.bankRef)} {...{ data, t, ta }} />
              <p className="callout">
                {t("This payment stays “Not verified” until the owner or deputy checks it.", "உரிமையாளர் அல்லது துணைப் பொறுப்பாளர் பார்க்கும் வரை இந்தப் பணம் “சரிபார்க்கவில்லை” என இருக்கும்.")}
              </p>
            </>
          )}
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
          {bill && (
            <div className="bill-total">
              <span>{t("Bill total", "பில் மொத்தம்")} <b>{rupees(bill.total)}</b></span>
              <div className="pay-ways">
                {payButton("paid", t("Paid in full · Cash", "முழு ரொக்கப் பணம்"))}
                {payButton("digital", t("Paid in full · UPI", "முழுப் பணம் · யூபிஐ"))}
                {payButton("later", t("Pay later", "பிறகு செலுத்துவார்"))}
              </div>
            </div>
          )}
          {bill && (
            <>
              <div className="form-grid">{shown.filter((f) => f.pay).map((f) => drawField(f))}</div>
              {bill.digital > 0 && <UsedNumber found={usedNumber(data, workspace.queue, values.bankRef)} {...{ data, t, ta }} />}
              <BillNotes {...{ bill, credit, asks, actor, values, update, t, ta, jcb: action === "jcb" }} />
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
    "Not received": "வரவில்லை",
    Open: "திறந்துள்ளது",
    Final: "முடிந்தது",
    Provisional: "தற்காலிகம்",
    "Not verified": "சரிபார்க்கவில்லை",
    "Do not deliver": "விநியோகிக்க வேண்டாம்",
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
// What the owner or deputy can do with bank money that is not verified. "Verified" is one tap.
// "Not received", and a number that was used before, ask once more.
export function PaymentActions({ receipt, load, state, t, ta, act }) {
  const [ask, setAsk] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function decide(type, p) {
    setBusy(true);
    setError("");
    try {
      await submit(type, { ref: receipt.id, ...p });
      setAsk("");
    } catch (e) {
      setError(sayError(e, ta));
    } finally {
      setBusy(false);
    }
  }
  const missing = ask === "missing";
  return (
    <>
      {ask ? (
        <div className="callout" role="alertdialog">
          {missing
            ? t("The money did not come? The bill stays unpaid.", "பணம் வரவில்லையா? பில் செலுத்தாததாக இருக்கும்.")
            : t("The same number was used for another payment. Did the money come twice in the bank?", "இதே எண் வேறு ஒரு பணத்திற்கும் உள்ளது. வங்கியில் பணம் இரண்டு முறை வந்ததா?")}
          <div className="row-actions">
            <button disabled={busy} onClick={() => (missing ? decide("notReceived") : decide("verify", { again: true }))}>
              {missing ? t("Yes, not received", "ஆம், வரவில்லை") : t("Yes, verified", "ஆம், வந்தது")}
            </button>
            <button disabled={busy} onClick={() => setAsk("")}>{t("Go back", "திரும்பு")}</button>
          </div>
        </div>
      ) : (
        <div className="row-actions">
          {receipt && (
            <>
              <button className="yes" disabled={busy} onClick={() => (receipt.sameRef ? setAsk("same") : decide("verify"))}>
                {t("Verified", "பணம் வந்தது")}
              </button>
              <button disabled={busy} onClick={() => setAsk("missing")}>{t("Not received", "வரவில்லை")}</button>
            </>
          )}
          {load && state !== "clear" && (
            <button disabled={busy} onClick={() => act("allowDelivery", { initial: { ref: load.id, dueDate: load.dueDate } })}>
              {forms.allowDelivery[0][ta ? 1 : 0]}
            </button>
          )}
        </div>
      )}
      {error && <p role="alert" className="form-error">{error}</p>}
    </>
  );
}
export const PaymentMark = ({ state, t, ta }) =>
  deliveryStop(state) ? (
    <p className="void-mark">{say(deliveryStop(state), ta)}</p>
  ) : (
    <p className="callout">
      {t(
        "Payment not verified. The shop settings allow delivery before it is verified.",
        "பணம் சரிபார்க்கப்படவில்லை. சரிபார்க்கும் முன் விநியோகிக்கக் கடை அமைப்பு அனுமதிக்கிறது.",
      )}
    </p>
  );
// The same number twice can be one payment shown two times.
export function UsedNumber({ found, data, t, ta }) {
  if (!found) return null;
  // A payment still waiting on this phone is an entry, not a receipt.
  const r = found.p ? { ...found.p, day: found.day, amount: found.p.digital || found.p.amount } : found;
  return (
    <p className="callout number-used" role="alert">
      <b>{t("This number was used before.", "இந்த எண் முன்பே பயன்படுத்தப்பட்டது.")}</b>{" "}
      {[data.customers[r.customer]?.name || r.customer, rupees(r.amount), dateLabel(r.day, ta)].join(" · ")}.{" "}
      {t("Check that this is a new payment.", "இது புதிய பணமா எனச் சரிபார்க்கவும்.")}
    </p>
  );
}
// Says what happens to the money that is not in the drawer yet.
function BillNotes({ bill, credit, asks, actor, values, update, t, ta, jcb }) {
  const { unpaid, digital, advance, needsOwner, warn } = bill,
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
          {!warn ? (
            t("Within the credit limit.", "கடன் வரம்புக்குள் உள்ளது.")
          ) : needsOwner ? (
            why
          ) : (
            <span className="credit-warning">
              <b>{t("Warning:", "எச்சரிக்கை:")}</b> {why} {t("You can still save this bill.", "இருந்தாலும் இந்த பில்லைச் சேமிக்கலாம்.")}
            </span>
          )}
          {asks && (
            <>
              {" "}
              {t("The owner must approve this bill.", "உரிமையாளர் இந்த பில்லை ஏற்க வேண்டும்.")}{" "}
              {!jcb && t("Do not deliver yet.", "இன்னும் விநியோகிக்க வேண்டாம்.")}{" "}
              {t("Money taken now is recorded at once.", "இப்போது பெற்ற பணம் உடனே பதிவாகும்.")}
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

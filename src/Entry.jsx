import React, { useEffect, useRef, useState } from "react";
import { X, Check, ArrowRight } from "lucide-react";
import { businessDay } from "../functions/ledger.js";
import { forms, labels, optionsTa, choices, typedChoices } from "./forms.js";
import { say } from "./messages.js";
import { submit, nextReceipt, freeShared } from "./store.js";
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
  const fields = freeShared ? spec.filter((f) => f.key !== "sms") : spec;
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
    }
    if (action === "book" && !initial?.collector) {
      v.collector = actor.uid;
      v.forDevice = actor.device;
    }
    if (v.book && v.serial === "")
      v.serial = (data.books[v.book]?.last || 0) + 1;
    if (action === "policy") Object.assign(v, data.settings.shop);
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
  const amount = Math.round(Math.round(Number(values.rate || 0) * 100) *
    Math.round(Number(values.quantity || 0) * 1000) / 1000) +
    Math.round(Number(values.delivery || 0) * 100) + Math.round(Number(values.tax || 0) * 100);
  const [more, setMore] = useState(false);
  const auto =
    action === "receipt" || (action === "sale" && Number(values.paid) > 0);
  const advanced = (f) =>
    (action === "sale" || action === "receipt") &&
    (f.optional || (action === "sale" && f.key === "load")) &&
    f.key !== "paid" &&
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
        const match = Object.values(data.customers).find(
          (c) => (c.name || c.id).toLowerCase() === p.customer.toLowerCase(),
        );
        if (match) p.customer = match.id;
        else {
          if ((p.paid || 0) < amount)
            throw Error(t("New customer? Take full cash or set up their credit limit in Sales & bills.",
              "புதிய வாடிக்கையாளர் முழுப் பணம் செலுத்த வேண்டும் அல்லது கடன் வரம்பை அமைக்கவும்."));
          p.newCustomer = true;
        }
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
        // A correction belongs to the day that is still open.
        (["close", "count", "submitDevice", "cancelBill", "reverseReceipt"].includes(action) &&
          data.settings.activeDay?.day &&
          data.days[data.settings.activeDay.day]?.status !== "final" &&
          data.settings.activeDay.day) ||
          businessDay(),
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
                  ? values.book +
                    "-" +
                    (nextReceipt(workspace, values.book) ??
                      t("Book full", "புத்தகம் முடிந்தது"))
                  : t("Assign a slip book", "ரசீது புத்தகம் ஒதுக்கவும்")}
              </strong>
            </p>
          )}
          <div className="form-grid">
            {fields
              .filter(
                (f) =>
                  (!f.show || f.show(values, data)) &&
                  (!auto ||
                    (f.key !== "serial" &&
                      !(
                        f.key === "book" &&
                        choices("myBooks", data, actor).length === 1
                      ))) &&
                  (more || !advanced(f)),
              )
              .map((f) => {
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
              })}
          </div>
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
              <span>{t("Bill total", "பில் மொத்தம்")} <b>{rupees(amount)}</b></span>
              <button className="button secondary" type="button" disabled={!amount}
                onClick={() => update("paid", String(amount / 100))}>
                {t("Paid in full · Cash", "முழு ரொக்கப் பணம்")}
              </button>
            </div>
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
            {busy ? t("Saving…", "பதிவாகிறது…") : t("Save entry", "சேமி")}
            <Check size={16} />
          </button>
        </div>
      </form>
    </Modal>
  );
}
// Contact details come from the private settings file, so they stay out of git.
const shopAddress = (import.meta.env.VITE_SHOP_ADDRESS || "").split("\n").filter(Boolean),
  shopPhone = import.meta.env.VITE_SHOP_PHONE || "";
export function PrintBill({ row, data, ta, onClose, onCancelBill }) {
  const t = (a, b) => (ta ? b : a);
  const lines = Object.values(data.loads).filter(x => x.bill === row.bill && x.customer === row.customer);
  const total = lines.reduce((sum, x) => sum + x.total, 0);
  const due = lines.reduce((sum, x) => sum + x.due, 0);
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
            {(shopAddress.length > 0 || shopPhone) && (
              <address>
                {shopAddress.map((line) => <div key={line}>{line}</div>)}
                {shopPhone && <div>{t("Phone", "தொலைபேசி")} {shopPhone}</div>}
              </address>
            )}
          </div>
          <div><small>{t("Sales bill", "விற்பனை பில்")}</small>
            <h2>{t("Bill copy", "பில் நகல்")} · {row.bill}</h2>
            <time>{date}</time>
          </div>
        </header>
        {row.cancelled && <p className="void-mark">{t("CANCELLED", "ரத்து செய்யப்பட்டது")}</p>}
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
          <div><dt>{t("Amount settled", "செலுத்திய தொகை")}</dt><dd>{rupees(row.cancelled ? 0 : total - due)}</dd></div>
          <div className="invoice-due"><dt>{t("Balance due", "நிலுவை")}</dt><dd>{rupees(due)}</dd></div>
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

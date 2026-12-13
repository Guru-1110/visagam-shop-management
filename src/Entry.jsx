import React, { useEffect, useRef, useState } from "react";
import { X, Check, ArrowRight } from "lucide-react";
import { businessDay } from "../functions/ledger.js";
import { forms, labels, optionsTa, choices } from "./forms.js";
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
        v[key] = choices(source, data, actor, v)[0]?.[0] || "";
      else if (kind === "date" && !optional) v[key] = businessDay();
      else if (kind === "check") v[key] = false;
      else v[key] = "";
    }
    if (action === "sale") {
      v.unit = data.stock[v.material]?.unit || "unit";
      v.rate = (data.stock[v.material]?.rate ?? 0) / 100;
      v.quantity = "1";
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
      if (key === "material" && action === "sale") {
        next.unit = data.stock[value]?.unit || v.unit;
        next.rate = (data.stock[value]?.rate ?? 0) / 100;
      }
      if (key === "book") next.serial = (data.books[value]?.last || 0) + 1;
      if (key === "customer") next.target = "";
      return next;
    });
  }
  const [more, setMore] = useState(false);
  const auto =
    action === "receipt" || (action === "sale" && Number(values.paid) > 0);
  const advanced = (f) =>
    (action === "sale" || action === "receipt") &&
    f.optional &&
    !["paid", "delivery", "tax"].includes(f.key) &&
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
          (field.show && !field.show(values)) ||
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
      if (action === "sale") {
        const match = Object.values(data.customers).find(
          (c) => (c.name || c.id).toLowerCase() === p.customer.toLowerCase(),
        );
        if (match) p.customer = match.id;
        else p.newCustomer = true;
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
        (["close", "count", "submitDevice"].includes(action) &&
          data.settings.activeDay?.day &&
          data.days[data.settings.activeDay.day]?.status !== "final" &&
          data.settings.activeDay.day) ||
          businessDay(),
        evidence,
      );
      onSaved(result);
      onClose();
    } catch (e) {
      setError(e.message);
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
          {action === "submitDevice" && (
            <p>
              {t(
                "Confirm all paper slips and offline entries from this device have been entered.",
                "இந்த சாதனத்தில் அனைத்து சீட்டுகளும் பதிவாகியுள்ளதை உறுதி செய்யவும்.",
              )}
            </p>
          )}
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
                  (!f.show || f.show(values)) &&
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
                  ls = labels[key],
                  list = f.source ? choices(f.source, data, actor, values) : [];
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
              <span>{t("Bill total", "பில் மொத்தம்")}</span>
              <b>
                {rupees(
                  Math.round(
                    (Number(values.rate || 0) * Number(values.quantity || 0) +
                      Number(values.delivery || 0) +
                      Number(values.tax || 0)) *
                      100,
                  ),
                )}
              </b>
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
export function PrintBill({ row, data, ta, onClose }) {
  const t = (a, b) => (ta ? b : a);
  return (
    <Modal title={t("Bill copy", "பில் நகல்")} onClose={onClose}>
      <article className="print-bill">
        <img
          className="shop-logo"
          src="/visagam-logo.png"
          alt="Visagam Building Materials"
        />
        <h2>
          {t("Bill copy", "பில் நகல்")} · {row.bill}
        </h2>
        <p>
          {data.customers[row.customer]?.name || row.customer} · {row.site}
        </p>
        <p>{row.day}</p>
        {Object.values(data.loads)
          .filter((x) => x.bill === row.bill && x.customer === row.customer)
          .map((x) => (
            <div className="print-line" key={x.id}>
              <span>
                {x.material} · {(x.quantity || 0) / 1000} {x.unit}
                <br />
                {x.id} · {t("Delivery", "போக்குவரத்து")} {rupees(x.delivery)} ·{" "}
                {t("Tax", "வரி")} {rupees(x.tax)}
              </span>
              <b>{rupees(x.total)}</b>
            </div>
          ))}
        <p>{t("Copy of the numbered shop bill", "கடை பில் புத்தகத்தின் நகல்")}</p>
      </article>
      <div className="modal-foot">
        <button className="button primary" onClick={() => window.print()}>
          {t("Print / Save PDF", "அச்சிடு / PDF சேமி")}
          <ArrowRight size={16} />
        </button>
      </div>
    </Modal>
  );
}

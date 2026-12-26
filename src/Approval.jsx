import React, { useState } from "react";
import { businessDay, deliveryStop, roles, waitingAmount } from "../functions/ledger.js";
import { creditGivenOn, deliveryFor, unverified, waitingFor } from "./bills.js";
import { itemText, optionsTa } from "./forms.js";
import { sayError } from "./messages.js";
import { dateLabel, deviceName, personName } from "./names.js";
import { submit } from "./store.js";
import { Badge, Modal, PaymentActions, UsedNumber, rupees } from "./Entry.jsx";

// A bill on credit that waits for the owner, or the record of what the owner decided.
export function Approval({ row, data, actor, t, ta, act, onSaved, onClose }) {
  // The row can change while this is open, for example when another phone decides first.
  const w = data.approvals[row.id] || row,
    bill = w.details,
    customer = data.customers[w.customer],
    receipts = Object.values(data.receipts),
    waiting = w.status === "waiting",
    neverCame = receipts.some((r) => r.id === w.id + "-bank" && r.notReceived),
    amount = waiting ? waitingAmount(w, receipts) : w.amount,
    dues = Object.values(data.loads)
      .filter((l) => l.customer === w.customer && l.id !== bill.load)
      .reduce((n, l) => n + l.due, 0),
    kept = receipts.filter((r) => r.held && !r.reversed && r.available > 0 && r.customer === w.customer);
  const [dueDate, setDueDate] = useState(w.dueDate),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function decide(type, p) {
    setBusy(true);
    setError("");
    try {
      onSaved(await submit(type, { ref: w.id, ...p }), type);
      onClose();
    } catch (e) {
      setError(sayError(e, ta));
    } finally {
      setBusy(false);
    }
  }
  const status = {
    waiting: t("Waiting for owner approval", "உரிமையாளர் ஒப்புதலுக்குக் காத்திருக்கிறது"),
    approved: t("Approved", "ஏற்கப்பட்டது"),
    refused: t("Refused", "மறுக்கப்பட்டது"),
  };
  const lines = [
    [t("Customer", "வாடிக்கையாளர்"), customer?.name || w.customer],
    customer?.phone && [
      t("Phone", "தொலைபேசி"),
      <a href={"tel:" + customer.phone}>{customer.phone}</a>,
    ],
    [t("Delivery site", "கட்டுமான இடம்"), bill.site],
    [t("Material", "பொருள்"), (bill.items || [bill]).map((x) => <div key={x.load}>{itemText(x, ta)}</div>)],
    [t("Bill total", "பில் மொத்தம்"), rupees(w.total)],
    w.paid > 0 && [t("Cash received", "பெற்ற ரொக்கம்"), rupees(w.paid)],
    w.digital > 0 && [
      t("UPI or Bank received", "யூபிஐ / வங்கி மூலம் பெற்றது"),
      rupees(w.digital) + (neverCame ? " · " + t("not received", "வரவில்லை") : ""),
    ],
    [
      waiting ? t("To pay later", "பிறகு செலுத்த வேண்டியது") : t("Amount decided", "முடிவு செய்த தொகை"),
      <b>{rupees(amount)}</b>,
    ],
    waiting && [t("Other dues", "மற்ற நிலுவை"), rupees(dues)],
    waiting && [t("Credit limit", "கடன் வரம்பு"), rupees(customer?.limit)],
    (!waiting || actor.role !== "owner") && [t("Due date", "கெடு தேதி"), w.dueDate],
    [t("Asked by", "கேட்டவர்"), `${personName(data, w.uid, ta)} · ${deviceName(data, w.device, ta)} · ${time(w.at, ta)}`],
    !waiting && [t("Decided by", "முடிவு செய்தவர்"), `${personName(data, w.decidedBy, ta)} · ${time(w.decidedAt, ta)}`],
    w.bill && [t("Bill", "பில்"), w.bill],
    w.reason && [t("Reason", "காரணம்"), w.reason],
  ].filter(Boolean);
  return (
    <Modal title={status[w.status]} onClose={onClose}>
      <div className="form-body">
        <dl className="details approval">
          {lines.map(([label, value]) => (
            <React.Fragment key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </React.Fragment>
          ))}
        </dl>
        {waiting && actor.role !== "owner" && (
          <p className="callout">
            {t("This is not a bill yet.", "இது இன்னும் பில் அல்ல.")}{" "}
            {!bill.job && t("Do not deliver.", "விநியோகிக்க வேண்டாம்.")}
          </p>
        )}
        {waiting && actor.role === "owner" && (
          <>
            <div className="form-grid">
              <label>
                <span>{t("Due date", "கெடு தேதி")}</span>
                <input type="date" required min={businessDay()} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </label>
              <label>
                <span>{t("Reason", "காரணம்")} · {t("optional", "விருப்பம்")}</span>
                <input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
            </div>
            <p className="pay-note">
              {t(
                "Approving allows this bill only. The credit limit does not change.",
                "இந்த பில்லுக்கு மட்டுமே அனுமதி. கடன் வரம்பு மாறாது.",
              )}
              {w.digital > 0 && !neverCame && !bill.job &&
                " " +
                  t(
                    "The UPI or bank money must still be verified before delivery.",
                    "விநியோகிக்கும் முன் யூபிஐ / வங்கிப் பணத்தைச் சரிபார்க்க வேண்டும்.",
                  )}
            </p>
          </>
        )}
        {w.status === "refused" && actor.role === "owner" && kept.length > 0 && (
          <div className="callout">
            {t("Money kept for this customer. Refund it or use it for dues.", "வாடிக்கையாளருக்காக வைத்துள்ள பணம். திருப்பிக் கொடுக்கவும் அல்லது நிலுவைக்கு வரவு வைக்கவும்.")}
            {kept.map((r) => (
              <div className="kept-line" key={r.id}>
                <b>{r.book}-{r.serial} · {rupees(r.available)}</b>
                {r.verified && (
                  <button className="text-btn" onClick={() => act("refund", { initial: { ref: r.id, amount: r.available / 100 } })}>
                    {t("Refund", "திருப்பிக் கொடு")}
                  </button>
                )}
                <button className="text-btn" onClick={() => act("useAdvance", { initial: { ref: r.id } })}>
                  {t("Use for dues", "நிலுவைக்கு வரவு வை")}
                </button>
              </div>
            ))}
          </div>
        )}
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
      {waiting && actor.role === "owner" && (
        <div className="modal-foot">
          <button className="button secondary" disabled={busy} onClick={() => decide("refuseBill", { reason })}>
            {t("Refuse", "மறு")}
          </button>
          <button className="button primary" disabled={busy || !dueDate} onClick={() => decide("approveBill", { amount, dueDate, reason })}>
            {ta ? `${rupees(amount)} கடனை ஏற்கிறேன்` : `Approve ${rupees(amount)} on credit`}
          </button>
        </div>
      )}
    </Modal>
  );
}
const time = (at, ta) =>
  new Intl.DateTimeFormat(ta ? "ta-IN" : "en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
  }).format(new Date(at));

// The owner sees at a glance who took goods today without paying in full.
export function CreditToday({ data, t, ta, act }) {
  const list = creditGivenOn(data, businessDay()),
    total = list.reduce((n, x) => n + x.amount, 0);
  return (
    <section className="panel table-panel credit-today">
      <div className="panel-heading">
        <h2>{t("Credit given today", "இன்று கொடுத்த கடன்")}{list.length > 0 && ` · ${rupees(total)}`}</h2>
      </div>
      {list.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t("Customer", "வாடிக்கையாளர்")}</th>
                <th>{t("Amount", "தொகை")}</th>
                <th>{t("Still to pay", "இன்னும் செலுத்த வேண்டியது")}</th>
                <th>{t("Due date", "கெடு தேதி")}</th>
                <th>{t("Bill made by", "பில் போட்டவர்")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.id + ":" + x.at}>
                  <td className="row-key">
                    <button className="text-btn" onClick={() => act("print", { row: data.loads[x.id], table: "loads" })}>
                      {data.customers[x.customer]?.name || x.customer}
                    </button>
                    <small>{x.bill}</small>
                  </td>
                  <td><b>{rupees(x.amount)}</b></td>
                  <td>{rupees(x.stillToPay)}</td>
                  <td>{dateLabel(x.dueDate, ta)}</td>
                  <td>{personName(data, x.by, ta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="remind-note">{t("No credit was given today.", "இன்று கடன் எதுவும் கொடுக்கவில்லை.")}</p>
      )}
    </section>
  );
}

// Every UPI and Bank payment that nobody has found in the bank yet, one card each.
export function UnverifiedList({ rows, data, actor, t, ta, act }) {
  return (
    <ul className="verify-list">
      {rows.map((r) => {
        const load = data.loads[r.target],
          waiting = waitingFor(data, r),
          state = load ? deliveryFor(data, load) : "clear";
        return (
          <li key={r.id}>
            <div className="verify-line">
              <b>{data.customers[r.customer]?.name || r.customer}</b>
              <b>{rupees(r.amount)}</b>
            </div>
            <div className="verify-line">
              <span>
                {ta ? optionsTa[r.mode] : r.mode} · {r.bankRef || t("No reference number", "எண் இல்லை")}
              </span>
              <span>{r.at ? time(r.at, ta) : dateLabel(r.day, ta)}</span>
            </div>
            <div className="verify-line">
              <span>
                {t("Receipt", "ரசீது")} {r.book}-{r.serial}
                {load && " · " + t("Bill", "பில்") + " " + load.bill}
              </span>
              <span>{t("Entered by", "பதிவு செய்தவர்")} {personName(data, r.collector, ta)}</span>
            </div>
            {waiting ? (
              <div><Badge ta={ta} value="Waiting" /></div>
            ) : (
              deliveryStop(state) && <div><Badge ta={ta} value="Do not deliver" /></div>
            )}
            {r.sameRef && <UsedNumber found={data.receipts[r.sameRef]} {...{ data, t, ta }} />}
            {roles.verify.includes(actor.role) && (
              <PaymentActions {...{ receipt: r, load, state, t, ta, act }} />
            )}
          </li>
        );
      })}
      {!rows.length && <li className="empty">{t("All payments are verified", "எல்லாப் பணமும் சரிபார்க்கப்பட்டது")}</li>}
    </ul>
  );
}
// On the owner's and the deputy's home page. The oldest payment comes first.
export function ToVerify({ data, actor, t, ta, act, onAll }) {
  const list = unverified(data).sort((a, b) => a.seq - b.seq),
    shown = list.slice(0, 5);
  return (
    <section className="panel table-panel to-verify">
      <div className="panel-heading">
        <h2>
          {t("Payments to verify", "சரிபார்க்க வேண்டிய பணம்")} · {list.length}
          {list.length > 0 && ` · ${rupees(list.reduce((n, r) => n + r.amount, 0))}`}
        </h2>
      </div>
      <UnverifiedList {...{ rows: shown, data, actor, t, ta, act }} />
      {list.length > shown.length && (
        <button className="text-btn" onClick={onAll}>{t("See all payments", "எல்லாவற்றையும் பார்")}</button>
      )}
    </section>
  );
}

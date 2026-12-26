// Who owes money, whom to remind today, and the WhatsApp message before it is opened.
import React, { useEffect, useState } from "react";
import { Check, MessageCircle } from "lucide-react";
import { businessDay, languages, roles } from "../functions/ledger.js";
import { rupees } from "./bills.js";
import { Modal } from "./Entry.jsx";
import { say, sayError } from "./messages.js";
import { dateLabel } from "./names.js";
import { dues, messageFor, reminderKey, reminderRows, reminders, whatsappLink } from "./reminders.js";
import { live, refresh, submit } from "./store.js";

const about = {
  shop: "Visagam Building Materials",
  phone: import.meta.env.VITE_SHOP_PHONE || "",
};
export const maySend = (actor) => roles.reminder.includes(actor.role);
// Opens the message on the screen first. "opened" is the last day it was opened in WhatsApp.
export function SendButton({ ask, opened, label, act, t, ta }) {
  return (
    <span className="send-whatsapp">
      <button className="button secondary" onClick={() => act("message", { ask })}>
        <MessageCircle size={16} />
        {label || t("Send on WhatsApp", "வாட்ஸ்அப்பில் அனுப்பு")}
      </button>
      {opened && (
        <small>
          <Check size={13} /> {t("Reminder opened", "நினைவூட்டல் திறக்கப்பட்டது")} · {dateLabel(opened, ta)}
        </small>
      )}
    </span>
  );
}

const tabName = { Tamil: "தமிழ்", English: "English" };
export function Message({ ask, data, queue, updated, online, t, ta, act, onClose }) {
  // Both previews are available immediately. The links work after a fresh sync,
  // or when they could not be fetched and the warning shows.
  const [since] = useState(Date.now),
    [asking, setAsking] = useState(true),
    [selected, select] = useState(null),
    [taps, setTaps] = useState({}),
    [error, setError] = useState("");
  const fresh = online && (!live || updated >= since),
    waiting = asking && !fresh;
  useEffect(() => {
    let open = true;
    setAsking(true);
    refresh().catch(() => {}).then(() => open && setAsking(false));
    return () => {
      open = false;
    };
  }, [online]);
  const today = businessDay(),
    message = messageFor(data, ask, { today, ...about }),
    customer = data.customers[message.customer],
    active = selected || message.lang,
    details = { customer: message.customer, kind: ask.kind, ref: ask.ref, bills: message.bills },
    key = reminderKey(today, details);
  // Include local entries while the phone is offline or waiting for acknowledgement.
  const recorded = React.useMemo(() => {
    const relevant = (e) => e.type === "reminder" && e.p.lang && reminderKey(e.day, e.p) === key;
    const saved = Object.values(data.events).filter(relevant);
    const pending = queue.filter((e) => e.state !== "rejected" && relevant(e))
      .map((e) => ({ ...e, status: "posted", at: e.created }));
    return reminderRows([...saved, ...pending]).find((row) => row.opened)?.opened || {};
  }, [data.events, queue, key]);
  // A posted entry leaves the queue before the new workspace arrives. Keep the
  // tap visible throughout that gap, even if WhatsApp takes focus immediately.
  const history = { ...recorded, ...(taps.key === key && taps.times) };
  const note = (lang) => {
    const at = Date.now();
    setTaps((previous) => ({
      key,
      times: { ...(previous.key === key && previous.times), [lang]: at },
    }));
    setError("");
    // The entry is kept on this phone first, so it is not lost when WhatsApp comes to the front.
    submit("reminder", { ...details, lang }, today, null, false).catch(
      (e) => setError(sayError(e, ta)),
    );
  };
  const edit = () =>
    act("customer", {
      initial: {
        customer: customer.name || customer.id,
        limit: customer.limit / 100,
        phone: customer.phone,
        lang: customer.lang || languages[0],
      },
      next: { id: "message", ask },
    });
  const title = t("Send on WhatsApp", "வாட்ஸ்அப்பில் அனுப்பு");
  return (
    <Modal title={title} onClose={onClose}>
      <div className="form-body message-body">
        {waiting && (
          <p className="message-wait" role="status">{t("Getting the latest dues…", "புதிய நிலுவை விவரம் பெறப்படுகிறது…")}</p>
        )}
        {!fresh && !waiting && (
          <p className="callout" role="alert">
            <b>{t("No connection to the shop.", "கடை இணைப்பு இல்லை.")}</b>{" "}
            {t("These dues were last updated on", "இந்த நிலுவை கடைசியாகப் புதுப்பிக்கப்பட்டது:")}{" "}
            <b>
              {new Date(updated).toLocaleString(ta ? "ta-IN" : "en-IN", {
                timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
              })}
            </b>
            . {t("Newer payments may be missing. Check before you send.", "புதிய பணம் விடுபட்டிருக்கலாம். அனுப்பும் முன் சரிபார்க்கவும்.")}
          </p>
        )}
        {message.problem ? (
          <p className="callout">{say(message.problem, ta)}</p>
        ) : (
          <>
            {message.paused && (
              <p className="callout">
                {t("This customer promised to pay on", "இந்த வாடிக்கையாளர் பணம் தருவதாகச் சொன்ன தேதி:")} <b>{dateLabel(message.paused, ta)}</b>.{" "}
                {t("Reminders are paused until then.", "அதுவரை நினைவூட்டல்கள் நிறுத்தப்பட்டுள்ளன.")}
              </p>
            )}
            {!live && (
              <p className="callout">
                {t("Demo: this shows the message only. WhatsApp is never opened.", "மாதிரி: இது செய்தியை மட்டும் காட்டும். வாட்ஸ்அப் திறக்காது.")}
              </p>
            )}
            <p className="message-to">
              <span>
                {t("To", "பெறுநர்")}: <b>{message.name}</b>
                {message.phone && <> · <span className="whole">+{message.phone}</span></>}
              </span>
              <button className="text-btn" onClick={edit}>
                {t("Change phone or language", "எண் அல்லது மொழியை மாற்று")}
              </button>
            </p>
            <div className="message-tabs" role="tablist" aria-label={t("Message language", "செய்தி மொழி")}>
              {languages.map((lang) => (
                <button key={lang} id={"tab-" + lang} role="tab" aria-selected={active === lang}
                  aria-controls="message-preview" tabIndex={active === lang ? 0 : -1}
                  onClick={() => select(lang)}
                  onKeyDown={(e) => {
                    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
                    e.preventDefault();
                    const first = e.key === "Home" || (e.key !== "End" && lang === "English");
                    select(first ? "Tamil" : "English");
                    const tabs = e.currentTarget.parentElement;
                    (first ? tabs.firstElementChild : tabs.lastElementChild).focus();
                  }}>
                  {tabName[lang]}
                </button>
              ))}
            </div>
            <pre id="message-preview" role="tabpanel" aria-labelledby={"tab-" + active}
              className="message-text" lang={active === "English" ? "en" : "ta"}>{message.texts[active]}</pre>
            {!message.phone && (
              <p className="callout" role="alert">
                {t("This customer has no phone number. Add it first.", "இந்த வாடிக்கையாளருக்கு தொலைபேசி எண் இல்லை. முதலில் அதைச் சேர்க்கவும்.")}
              </p>
            )}
          </>
        )}
        {Object.keys(history).length > 0 && (
          <p className="message-opened" role="status">
            <Check size={16} /> {t("Reminder opened", "நினைவூட்டல் திறக்கப்பட்டது")} · {dateLabel(today, ta)}.{" "}
            {live && t("Press Send in WhatsApp. This app cannot see if it was sent.", "வாட்ஸ்அப்பில் அனுப்பு பொத்தானை அழுத்தவும். அனுப்பியதா என்பதை இந்த ஆப் அறியாது.")}
          </p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="modal-foot message-foot">
        <button className="button secondary" onClick={onClose}>{t("Close", "மூடு")}</button>
        {message.text &&
          (!message.phone ? (
            <button className="button primary" onClick={edit}>{t("Add phone number", "தொலைபேசி எண்ணைச் சேர்")}</button>
          ) : waiting ? (
            <button className="button primary" disabled>{t("Please wait…", "காத்திருக்கவும்…")}</button>
          ) : (
            <div className="message-actions">
              {languages.map((lang) => (
                <div key={lang}>
                  {live ? (
                    <a className="button primary" href={whatsappLink(message.phone, message.texts[lang])}
                      target="_blank" rel="noreferrer" onClick={() => note(lang)}>
                      {lang === "Tamil" ? t("Send in Tamil", "தமிழில் அனுப்பு") : t("Send in English", "ஆங்கிலத்தில் அனுப்பு")}
                    </a>
                  ) : (
                    <button className="button primary" onClick={() => note(lang)}>
                      {lang === "Tamil" ? t("Mark Tamil as opened (demo)", "தமிழைத் திறந்ததாகக் குறி (மாதிரி)") :
                        t("Mark English as opened (demo)", "ஆங்கிலத்தைத் திறந்ததாகக் குறி (மாதிரி)")}
                    </button>
                  )}
                  {history[lang] && (
                    <time data-language={lang} dateTime={new Date(history[lang]).toISOString()}>
                      <Check size={15} /> {new Date(history[lang]).toLocaleTimeString(ta ? "ta-IN" : "en-IN", {
                        timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false,
                      })}
                    </time>
                  )}
                </div>
              ))}
            </div>
          ))}
      </div>
    </Modal>
  );
}

const columns = [
  ["Not due", "கெடு ஆகவில்லை"],
  ["1–30 days late", "1–30 நாள் தாமதம்"],
  ["31–60 days late", "31–60 நாள் தாமதம்"],
  ["61–90 days late", "61–90 நாள் தாமதம்"],
  ["Over 90 days late", "90 நாளுக்கு மேல்"],
];
export function Dues({ data, t, ta, act }) {
  const today = businessDay(),
    list = dues(data, today),
    groups = reminders(list, today),
    paused = list.filter((x) => x.paused).length,
    total = (pick) => list.reduce((n, x) => n + pick(x), 0),
    money = (n) => (n ? rupees(n) : "—");
  const open = (x) => act("statement", { row: { id: x.id }, table: "customers" });
  const send = (x) => <SendButton {...{ act, t, ta }} ask={{ kind: "due", customer: x.id }} opened={x.reminded} />;
  const checking = (x) =>
    x.checking > 0 && <small>{t("Being verified", "சரிபார்ப்பில் உள்ளது")}: {rupees(x.checking)}</small>;
  return (
    <>
      <section className="panel remind-panel">
        <div className="panel-heading">
          <h2>{t("Today's reminders", "இன்றைய நினைவூட்டல்கள்")}</h2>
        </div>
        {[
          ["overdue", "Overdue", "கெடு தாண்டியது"],
          ["today", "Due today", "இன்று கெடு"],
          ["tomorrow", "Due tomorrow", "நாளை கெடு"],
        ].map(
          ([id, en, tm]) =>
            groups[id].length > 0 && (
              <div key={id} className={"remind-group " + id}>
                <h3>{t(en, tm)} · {groups[id].length}</h3>
                <ul>
                  {groups[id].map((x) => (
                    <li key={x.id}>
                      <div>
                        <button className="text-btn" onClick={() => open(x)}>{x.name}</button>
                        <b>{rupees(x.late || x.bills.filter((b) => b.dueDate === x.bills[0].dueDate).reduce((n, b) => n + b.due, 0))}</b>
                        {x.days > 0 && <small>{x.days} {x.days === 1 ? t("day late", "நாள் தாமதம்") : t("days late", "நாள் தாமதம்")}</small>}
                        {x.promise && <small>{t("Promised date passed", "வாக்குறுதி தேதி கடந்தது")}: {dateLabel(x.promise, ta)}</small>}
                        {checking(x)}
                      </div>
                      {send(x)}
                    </li>
                  ))}
                </ul>
              </div>
            ),
        )}
        {!Object.values(groups).some((g) => g.length) && (
          <p className="remind-note">{t("No reminders today.", "இன்று நினைவூட்டல்கள் இல்லை.")}</p>
        )}
        {paused > 0 && (
          <p className="remind-note">
            {t("Paused because the customer promised a date:", "வாடிக்கையாளர் தேதி சொன்னதால் நிறுத்தப்பட்டவை:")} <b>{paused}</b>
          </p>
        )}
      </section>
      <section className="panel table-panel">
        <div className="panel-heading">
          <h2>{t("All dues", "எல்லா நிலுவைகள்")}</h2>
        </div>
        <div className="table-scroll">
          <table className="dues-table">
            <thead>
              <tr>
                <th>{t("Customer", "வாடிக்கையாளர்")}</th>
                <th>{t("Total due", "மொத்த நிலுவை")}</th>
                {columns.map(([en, tm]) => <th key={en}>{t(en, tm)}</th>)}
                <th>{t("Promised date", "வாக்குறுதி தேதி")}</th>
                <th>{t("Last payment", "கடைசி பணம்")}</th>
                <th aria-label={t("Send on WhatsApp", "வாட்ஸ்அப்பில் அனுப்பு")} />
              </tr>
            </thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.id}>
                  <td className="row-key">
                    <button className="text-btn" onClick={() => open(x)}>{x.name}</button>
                  </td>
                  <td><b>{rupees(x.due)}</b>{checking(x)}</td>
                  {x.parts.map((n, i) => <td key={i} className={i && n ? "late" : ""}>{money(n)}</td>)}
                  <td>
                    {dateLabel(x.promise, ta)}
                    {x.paused && <small>{t("Reminders paused", "நினைவூட்டல் நிறுத்தம்")}</small>}
                  </td>
                  <td>
                    {x.last ? <>{rupees(x.last.amount)}<small>{dateLabel(x.last.day, ta)}</small></> : "—"}
                  </td>
                  <td>{send(x)}</td>
                </tr>
              ))}
            </tbody>
            {list.length > 0 && (
              <tfoot>
                <tr>
                  <th>{t("All customers", "எல்லா வாடிக்கையாளர்கள்")} · {list.length}</th>
                  <td><b>{rupees(total((x) => x.due))}</b></td>
                  {columns.map(([en], i) => <td key={en}><b>{money(total((x) => x.parts[i]))}</b></td>)}
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
          {!list.length && <div className="empty">{t("Nobody owes money.", "யாரிடமும் நிலுவை இல்லை.")}</div>}
        </div>
      </section>
    </>
  );
}

import React, { useState } from "react";
import { ClipboardCheck, Download, FileUp } from "lucide-react";
import { businessDay, signedOff } from "../functions/ledger.js";
import { closingDay } from "./bills.js";
import { Modal, rupees } from "./Entry.jsx";
import { submit } from "./store.js";
import { deviceName, personName } from "./names.js";
export function Reconcile({ data, actor, t, ta, queue }) {
  const day = closingDay(data),
    d = data.days[day] || {},
    counted = d.counted != null;
  const entries = (t) => Object.values(data[t] || {}),
    gap = entries("books").flatMap((b) =>
      Array.from(
        { length: Math.max(0, b.last - b.start + 1) },
        (_, i) => b.start + i,
      )
        .filter((n) => !b.used[n])
        .map((n) => b.id + "-" + n),
    );
  const devices = entries("devices").filter(
      (v) => v.active && v.expected !== false && !signedOff(v, day),
    ),
    digital = entries("receipts").filter((r) => !r.verified && !r.reversed);
  const final = d.status === "final";
  const custody = final && d.custody ? d.custody : entries("funds");
  // Cash that came in on the days after this one is in the drawer too.
  const later = entries("days").reduce((n, x) => n + (x.id > day ? x.cash || 0 : 0), 0),
    drawer = data.funds.drawer?.balance,
    laterInCount = counted && d.physical != null ? d.physical - d.counted : 0;
  const expected = final ? d.expected : drawer == null ? null : drawer - later;
  return (
    <section className="panel recon">
      <div className="panel-heading">
        <h2>{t("Closing worksheet", "நாள் முடிவு கணக்கு")}</h2>
        <span>{day}</span>
      </div>
      <div className="recon-grid">
        {[
          [t("Physical count", "எண்ணிய பணம்"), counted ? rupees(d.physical ?? d.counted) : "—"],
          ...(laterInCount
            ? [[t("Cash of later days", "அடுத்த நாட்களின் பணம்"), rupees(laterInCount)]]
            : []),
          [
            t("Expected drawer", "கல்லா இருப்பு"),
            counted && expected != null ? rupees(expected) : "—",
          ],
          [
            t("Difference", "வேறுபாடு"),
            counted && expected != null ? rupees(d.counted - expected) : "—",
          ],
          [
            t("Driver cash outstanding", "ஓட்டுநர் கையிருப்பு"),
            rupees(
              custody
                .filter((x) => x.id !== "drawer")
                .reduce((n, x) => n + x.balance, 0),
            ),
          ],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <dl className="recon-list">
        {[
          [t("Missing slip numbers", "விடுபட்ட ரசீதுகள்"), (final ? d.gaps || [] : gap).join(", ") || "—"],
          [
            t("Devices yet to finish", "முடிக்காத சாதனங்கள்"),
            (final ? d.missingDevices || [] : devices.map((v) => v.id))
              .map((id) => deviceName(data, id, ta))
              .join(", ") || "—",
          ],
          [
            t("Unverified bank receipts", "சரிபார்க்காத வங்கி வரவு"),
            final && d.pendingBank ? d.pendingBank.length : digital.length,
          ],
          [t("Unsynced on this device", "இந்த சாதன நிலுவை"), queue.length],
        ].map(([k, v]) => (
          <React.Fragment key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </React.Fragment>
        ))}
      </dl>
    </section>
  );
}
export function Statement({ row, table, data, t, ta, onClose, onReverse }) {
  const customer = table === "customers" ? row.id : row.customer;
  const receipt = table === "receipts";
  const loads = Object.values(data.loads).filter(
    (x) => x.customer === customer,
  );
  const payments = Object.values(data.receipts).filter(
    (x) => x.customer === customer,
  );
  return (
    <Modal
      title={
        receipt
          ? t("Payment receipt", "பண ரசீது")
          : t("Customer statement", "வாடிக்கையாளர் கணக்கு")
      }
      onClose={onClose}
    >
      <article className="print-bill">
        <img
          className="shop-logo"
          src="/visagam-logo.png"
          alt="Visagam Building Materials"
        />
        <h2>{data.customers[customer]?.name || customer}</h2>
        {receipt ? (
          <>
            <p>
              {row.book}-{row.serial} · {row.day} · {row.mode}
            </p>
            <div className="bill-total">
              <span>{t("Received", "பெற்றது")}</span>
              <b>{rupees(row.amount)}</b>
            </div>
            {row.reversed && (
              <p className="void-mark">{t("REVERSED", "ரத்து செய்யப்பட்டது")}</p>
            )}
            <p>
              {t("Collector", "வசூலித்தவர்")} · {personName(data, row.collector, ta)}
            </p>
            {Object.entries(row.allocations).map(([id, amt]) => (
              <div className="print-line" key={id}>
                {id}
                <b>{rupees(amt)}</b>
              </div>
            ))}
            {row.held && row.available > 0 && (
              <p>{t("Kept for the customer:", "வாடிக்கையாளருக்காக வைத்துள்ளது:")} {rupees(row.available)}</p>
            )}
            <p hidden={!!row.reversed}>
              {row.verified
                ? t("Verified", "உறுதி செய்யப்பட்டது")
                : t("Awaiting bank verification", "வங்கி சரிபார்ப்பு நிலுவை")}
            </p>
          </>
        ) : (
          <>
            {loads.map((l) => (
              <div className="print-line" key={l.id}>
                <span>
                  {l.bill} · {l.material}
                  {l.cancelled && " · " + t("Cancelled", "ரத்து")}
                  <br />
                  {l.site} · {t("Due by", "கெடு")} {l.dueDate}
                </span>
                <span>
                  {rupees(l.total)}
                  <br />
                  {t("Due", "நிலுவை")} {rupees(l.due)}
                </span>
              </div>
            ))}
            {payments.map((p) => (
              <div className="print-line" key={p.id}>
                <span>
                  {p.day} · {p.book}-{p.serial}
                  {p.reversed && " · " + t("Reversed", "ரத்து")}
                </span>
                <b>{rupees(p.amount)}</b>
              </div>
            ))}
            <div className="bill-total">
              {t("Balance due", "மொத்த நிலுவை")}
              <b>{rupees(loads.reduce((n, l) => n + l.due, 0))}</b>
            </div>
          </>
        )}
      </article>
      <div className="modal-foot">
        {receipt && onReverse && !row.reversed && !row.refunded && (
          <button className="button secondary" onClick={onReverse}>
            {t("Reverse receipt", "ரசீதை ரத்து செய்")}
          </button>
        )}
        <button className="button primary" onClick={() => window.print()}>
          {t("Print / Save PDF", "அச்சிடு / PDF சேமி")}
        </button>
      </div>
    </Modal>
  );
}
export function OpeningImport({ t, onClose }) {
  const [rows, R] = useState([]),
    [result, U] = useState(""),
    [busy, B] = useState(false);
  async function read(file) {
    try {
      if (!file || file.size > 1000000)
        throw Error("Select a JSON file up to 1 MB");
      const json = JSON.parse(await file.text());
      if (!Array.isArray(json) || !json.length || json.length > 500)
        throw Error("Use 1–500 opening rows");
      const refs = new Set();
      for (const row of json) {
        if (!row.ref || refs.has(row.ref) || !row.ownerSign || !row.accountant)
          throw Error("Each row needs a unique reference and both sign-offs");
        refs.add(row.ref);
      }
      R(json);
      U("");
    } catch (e) {
      R([]);
      U(e.message);
    }
  }
  async function run() {
    B(true);
    let done = 0;
    try {
      for (const row of rows) {
        const p = { ...row };
        if (p.amount != null) p.amount = Math.round(Number(p.amount) * 100);
        if (p.quantity != null)
          p.quantity = Math.round(Number(p.quantity) * 1000);
        const result = await submit("opening", p);
        if (result.status !== "posted")
          throw Error(result.reason || "Row needs review");
        done++;
      }
      U(done + " opening rows reconciled");
      R([]);
    } catch (e) {
      U(done + " rows completed. " + e.message);
    } finally {
      B(false);
    }
  }
  return (
    <Modal
      title={t("Import signed openings", "தொடக்க இருப்பு இறக்குமதி")}
      onClose={onClose}
    >
      <div className="form-body">
        <p>
          {t(
            "Use the signed schedule. Amounts in the file are rupees, stock quantities are in the material’s registered unit.",
            "ஒப்புதல் பெற்ற விவரங்களை பயன்படுத்தவும். பணம் ரூபாயில், சரக்கு அதன் பதிவு செய்த அலகில் இருக்க வேண்டும்.",
          )}
        </p>
        <a className="text-btn" href="/opening-example.json" download>
          <Download size={15} />
          {t("Download example", "மாதிரி பதிவிறக்கு")}
        </a>
        <input
          type="file"
          accept="application/json,.json"
          onChange={(e) => read(e.target.files[0])}
        />
        <p role="status">
          {result || rows.length + " " + t("rows selected", "வரிகள்")}
        </p>
      </div>
      <div className="modal-foot">
        <button
          disabled={!rows.length || busy}
          className="button primary"
          onClick={run}
        >
          <FileUp size={15} />
          {t("Import openings", "இறக்குமதி")}
        </button>
      </div>
    </Modal>
  );
}

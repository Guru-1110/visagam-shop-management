// Customer lists in and out as CSV files.
import React, { useState } from "react";
import { Download, FileUp } from "lucide-react";
import { businessDay } from "../functions/ledger.js";
import { csvText, exportList, lists, readImport, template } from "./csv.js";
import { Modal, rupees } from "./Entry.jsx";
import { say, sayError } from "./messages.js";
import { dateLabel } from "./names.js";
import { refresh, submit } from "./store.js";

export function saveFile(name, text, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ImportCustomers({ data, t, ta, onSaved, onClose }) {
  const [file, setFile] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  // It is checked again when new records arrive, because another phone may add a customer.
  const list = file && readImport(file, data, businessDay()),
    rows = list?.rows || [],
    wrong = rows.filter((r) => r.problems.length).length;
  async function choose(input) {
    const chosen = input.files[0];
    setError("");
    setFile(null);
    if (!chosen) return;
    setBusy(true);
    try {
      if (chosen.size > 1000000) throw Error("Use a file with up to 500 customers");
      await refresh();
      setFile(new Uint8Array(await chosen.arrayBuffer()));
    } catch (e) {
      setError(sayError(e, ta));
    } finally {
      setBusy(false);
      // The same file can be chosen again after it is corrected.
      input.value = "";
    }
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await submit("importCustomers", { rows: rows.map((r) => r.value) });
      onSaved(rows.length);
      onClose();
    } catch (e) {
      setError(sayError(e, ta));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={t("Import customers and old dues", "வாடிக்கையாளர், பழைய நிலுவை சேர்")} onClose={onClose} wide>
      <div className="form-body import-body">
        <p>
          {t(
            "1. Download the example file. 2. Fill it in with Excel and save it as “CSV UTF-8”. 3. Choose the file here and check the list. Amounts are in rupees. Dates are day/month/year.",
            "1. மாதிரிக் கோப்பைப் பதிவிறக்கவும். 2. Excel-இல் நிரப்பி “CSV UTF-8” ஆகச் சேமிக்கவும். 3. இங்கே கோப்பைத் தேர்ந்தெடுத்து பட்டியலைச் சரிபார்க்கவும். தொகை ரூபாயில். தேதி நாள்/மாதம்/வருடம்.",
          )}
        </p>
        <button className="text-btn" onClick={() => saveFile("visagam-customers-example.csv", template(ta))}>
          <Download size={15} /> {t("Download example", "மாதிரி பதிவிறக்கு")}
        </button>
        <label className="button secondary choose-file">
          <FileUp size={16} /> {t("Choose CSV file", "CSV கோப்பைத் தேர்ந்தெடு")}
          <input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => choose(e.target)} />
        </label>
        {list?.error && <p className="error" role="alert">{say(list.error, ta)}</p>}
        {rows.length > 0 && (
          <>
            <p role="status" className="import-total">
              <b>{rows.length}</b> {t("customers", "வாடிக்கையாளர்கள்")} · {t("Old dues", "பழைய நிலுவை")} <b>{rupees(list.due)}</b>
            </p>
            {wrong > 0 && (
              <p className="error" role="alert">
                {t(`Rows to correct: ${wrong}. Nothing is saved until every row is right. Correct the file and choose it again.`,
                  `திருத்த வேண்டிய வரிகள்: ${wrong}. எல்லா வரிகளும் சரியாகும் வரை எதுவும் சேமிக்கப்படாது. கோப்பைத் திருத்தி மீண்டும் தேர்ந்தெடுக்கவும்.`)}
              </p>
            )}
            <div className="table-scroll">
              <table className="import-table">
                <thead>
                  <tr>
                    <th>{t("Row", "வரி")}</th>
                    <th>{t("Customer", "வாடிக்கையாளர்")}</th>
                    <th>{t("Phone", "தொலைபேசி")}</th>
                    <th>{t("Credit limit", "கடன் வரம்பு")}</th>
                    <th>{t("Old due", "பழைய நிலுவை")}</th>
                    <th>{t("Due date", "கெடு தேதி")}</th>
                    <th>{t("Bill number", "பில் எண்")}</th>
                  </tr>
                </thead>
                <tbody>
                  {/* Wrong rows first, so they are seen in a long list. */}
                  {[...rows].sort((a, b) => b.problems.length - a.problems.length).map(({ line, value: v, problems, warnings }) => (
                    <tr key={line} className={problems.length ? "wrong" : ""}>
                      <td>{line}</td>
                      <td className="row-key">
                        <b>{v.customer || "—"}</b>
                        {problems.map((x) => <small key={x} className="problem">{say(x, ta)}</small>)}
                        {warnings.map((x) => <small key={x}>{say(x, ta)}</small>)}
                      </td>
                      <td>{v.phone || "—"}</td>
                      <td>{v.limit == null ? t("Shop’s limit", "கடை வரம்பு") : rupees(v.limit)}</td>
                      <td>{v.due ? rupees(v.due) : "—"}</td>
                      <td>{/^\d{4}-\d\d-\d\d$/.test(v.dueDate) && !problems.includes("Invalid date") ? dateLabel(v.dueDate, ta, { day: "numeric", month: "short", year: "numeric" }) : v.dueDate || "—"}</td>
                      <td>{v.bill || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div className="modal-foot">
        <button className="button secondary" onClick={onClose}>{t("Close", "மூடு")}</button>
        <button className="button primary" disabled={busy || !rows.length || wrong > 0} onClick={save}>
          {t("Save all customers", "அனைவரையும் சேமி")}
        </button>
      </div>
    </Modal>
  );
}
// The owner's lists for Excel. They hold phone numbers, so only the owner gets them.
export const ExportLists = ({ data, t, ta }) => (
  <div className="ops-line">
    <span>{t("Download lists for Excel (CSV)", "Excel பட்டியல்கள் (CSV) பதிவிறக்கு")}:</span>
    {Object.entries(lists).map(([kind, names]) => (
      <button
        key={kind}
        className="text-btn"
        onClick={() => saveFile(`visagam-${kind}-${businessDay()}.csv`, csvText(exportList(kind, data, businessDay(), ta)))}
      >
        <Download size={15} /> {names[ta ? 1 : 0]}
      </button>
    ))}
  </div>
);

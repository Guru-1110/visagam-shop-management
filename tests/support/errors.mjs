// Every error text in the source, so none can be forgotten in Tamil.
import { readFileSync } from "node:fs";
// In these files every sentence is a message for a person.
const rules = ["functions/ledger.js", "supabase/functions/shop/index.ts", "src/store.js", "src/freeClient.js"];
// In these only what is thrown, noted as a problem, or refused.
const screens = [
  "src/csv.js", "src/reminders.js", "src/backup.js", "src/App.jsx", "src/Entry.jsx", "src/Lists.jsx", "src/Reconcile.jsx",
  "src/Paper.jsx", "src/Dues.jsx", "src/Approval.jsx", "src/practice.js", "src/statement.js", "src/bills.js",
];
export const read = (file) => readFileSync(new URL("../../" + file, import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
// The words between the brackets of a call, with brackets inside it.
function callAt(text, start) {
  let depth = 0,
    quote = "";
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = "";
    } else if (`"'\``.includes(c)) quote = c;
    else if (c === "(") depth++;
    else if (c === ")" && !--depth) return text.slice(start + 1, i);
  }
  return "";
}
const strings = (code) =>
  [...code.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`)).filter((s) => /^[A-Z][^{}<>]* /.test(s));
export function messagesInSource() {
  const found = new Map();
  for (const file of rules) for (const s of strings(read(file))) found.set(s, file);
  for (const file of screens) {
    const text = read(file);
    for (const m of text.matchAll(/\b(?:assert|Error|refuse|(?:problems|warnings)\.push)\(/g))
      for (const s of strings(callAt(text, m.index + m[0].length - 1))) found.set(s, file);
  }
  return found;
}

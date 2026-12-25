// Every error text in the source, so none can be forgotten in Tamil.
import { readFileSync } from "node:fs";
export const files = [
  "functions/ledger.js", "supabase/functions/shop/index.ts", "src/store.js", "src/freeClient.js", "src/reminders.js",
  "src/csv.js", "src/backup.js", "src/App.jsx", "src/Entry.jsx", "src/Lists.jsx", "src/Reconcile.jsx", "src/Paper.jsx", "src/Dues.jsx", "src/Approval.jsx",
];
// The words between the brackets of a call, with brackets inside it.
function callAt(text, start) {
  let depth = 0, quote = "";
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
const strings = (code) => [...code.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`));
export function messagesInSource() {
  const found = new Map();
  for (const file of files) {
    const text = readFileSync(new URL("../../" + file, import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
    for (const m of text.matchAll(/\b(assert|refuse|review|Error|problem|problems\.push|warnings\.push|record)\(/g)) {
      if (/function \w*$/.test(text.slice(0, m.index))) continue;
      const code = callAt(text, m.index + m[0].length - 1);
      // Only a sentence is a message. The test of an assert can hold names of fields.
      for (const s of strings(code).filter((s) => /^[A-Z].* /.test(s))) found.set(s, file);
    }
  }
  return found;
}

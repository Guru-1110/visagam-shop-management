// Every error is shown in simple English and in Tamil.
import test from "node:test";
import assert from "node:assert/strict";
import { labelsInMessages, say, sayError } from "../src/messages.js";
import { emptyData } from "../functions/ledger.js";
import { optionsTa } from "../src/forms.js";
import { messagesInSource, read } from "./support/errors.mjs";
const tamil = /[\u0B80-\u0BFF]/;
// Sentences in the rules that are not shown as errors.
const notErrors = [
  ...Object.keys(optionsTa), "Unknown ", "Bill number", "Supplier name", "Customer name", "Driver name", "Opening balance", "Whole shop", "Outside transport",
];

test("every error in the source has simple English and Tamil", () => {
  const found = [...messagesInSource()].filter(([m]) => !notErrors.includes(m));
  assert(found.length > 120, "the search finds them: " + found.length);
  const missing = found.filter(([m]) => !tamil.test(say(m, true)));
  assert.deepEqual(missing.map(([m, file]) => file + ": " + m), []);
  // Words the shop's staff should not have to guess.
  const hard = found
    .map(([m]) => say(m, false))
    .filter((m) => /\b(invalid|insufficient|discrepancy|reconcile|provisional|authenticat\w*|reservation|paise$|identity|reference|exception|integer|non-|allowance|unapplied|revision)\b/i.test(m));
  assert.deepEqual(hard, []);
  const long = found.map(([m]) => say(m, false)).filter((m) => m.split(" ").length > 24);
  assert.deepEqual(long, []);
});
test("names in an error are translated, and a missing record says what to do", () => {
  const labels = [...read("functions/ledger.js").matchAll(/\bname\([^,()]+, "([^"]+)"\)/g)].map((m) => m[1]);
  assert(labels.length >= 4);
  for (const label of ["Reference", ...labels]) {
    assert(labelsInMessages[label], label);
    assert.match(say(label + " is invalid", true), tamil);
    assert.doesNotMatch(say(label + " is invalid", false), /invalid/);
  }
  for (const table of Object.keys(emptyData())) {
    const text = "Unknown " + table + " reference: M-1";
    assert.match(say(text, true), /M-1/);
    assert.match(say(text, true), tamil);
    assert.doesNotMatch(say(text, false), /Unknown|reference/);
  }
  assert.equal(say("Row 4: Invalid date", true), "வரி 4: தேதி சரியாக இல்லை");
  assert.equal(say("Row 4: Name is invalid", false), "Row 4: Check the name. It is empty, too long, or has / or \\ in it");
});
test("an error nobody expected still says something in both languages, and keeps the detail", () => {
  assert.equal(sayError(Error("x is not a function"), false), "Something went wrong. Try again. (x is not a function)");
  assert.match(sayError(Error("x is not a function"), true), tamil);
  for (const m of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "Failed to send a request to the Edge Function", "Edge Function returned a non-2xx status code"]) {
    assert.equal(sayError(Error(m), false), "The internet or the shop server is not answering. Try again");
    assert.match(sayError(Error(m), true), tamil);
  }
  assert.equal(sayError(Error("Invalid login credentials"), false), "The email or password is wrong");
  assert.match(sayError(Error("email rate limit exceeded"), true), tamil);
  // Tamil that a person typed, a known message and nothing at all stay as they are.
  assert.equal(sayError("காரணம் இல்லை", true), "காரணம் இல்லை");
  assert.equal(sayError("", true), "");
  // Something a person typed as a reason is never changed.
  assert.equal(say("Lorry was late", true), "Lorry was late");
});
test("no screen shows an error without translating it", () => {
  for (const file of ["App", "Entry", "Lists", "Reconcile", "Dues", "Approval", "Paper"]) {
    const bare = read(`src/${file}.jsx`)
      .split("\n")
      .filter((line) => /\b(e|error|err|state|s)\.(message|lastError)\b/.test(line) && !/sayError\(|both\(/.test(line) && !/^\s*\{?\(?s(tate)?\.lastError( \|\| .*)?$/.test(line));
    assert.deepEqual(bare.map((x) => x.trim()), [], file);
  }
});

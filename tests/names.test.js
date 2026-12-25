import test from "node:test";
import assert from "node:assert/strict";
import { loadName } from "../src/names.js";

test("a load that the app numbered shows a short code, and one that a person numbered stays as typed", () => {
  assert.equal(loadName("L-791bb387-fb45-42f0-b8fc-4924d77a6ef8"), "L-7A6EF8");
  for (const typed of ["L-2401", "LOAD-BROWSER", "OLD-1", "ல-5"]) assert.equal(loadName(typed), typed);
});

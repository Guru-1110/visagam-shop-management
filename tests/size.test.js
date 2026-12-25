// A phone on a slow connection downloads these before the shop opens.
import test from "node:test";
import assert from "node:assert/strict";
import { stat } from "node:fs/promises";

test("the logo and the app icons are under 50 KB each", async () => {
  for (const name of ["visagam-logo.png", "logo-print.png", "icon-192.png", "icon-512.png"]) {
    const { size } = await stat(new URL("../public/" + name, import.meta.url));
    assert(size < 50 * 1024, `${name} is ${Math.round(size / 1024)} KB`);
  }
});

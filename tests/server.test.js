import test from "node:test";
import assert from "node:assert/strict";
import { fakeSupabase } from "./support/fake-supabase.mjs";

async function open(t) {
  const shop = await fakeSupabase();
  t.after(shop.close);
  const owner = shop.addUser("owner@example.test", { role: "owner" });
  const cashier = shop.addUser("cashier@example.test", { role: "cashier" });
  const driver = shop.addUser("driver@example.test", { role: "driver" });
  shop.put("settings", "shop", { scope: "Pilot", stage: "2" });
  return { shop, owner, cashier, driver };
}

test("an expired sign-in is reported separately from a refused device", async (t) => {
  const { shop, owner } = await open(t);
  assert.equal((await shop.call(owner, "workspace")).status, 200);
  const expired = await shop.call(owner, "workspace", {}, { signedIn: false });
  assert.equal(expired.status, 401);
  const refused = await shop.call({ ...owner, device: "another-phone" }, "workspace");
  assert.equal(refused.status, 403);
});
test("a busy sign-in service is a temporary problem, not a refusal", async (t) => {
  const { shop, owner } = await open(t);
  for (const status of [429, 500]) {
    shop.state.authStatus = status;
    assert.equal((await shop.call(owner, "workspace")).status, 503);
  }
});

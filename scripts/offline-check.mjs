// Checks that the ledger opens and entries post exactly once when a phone loses its signal.
import assert from "node:assert/strict";
import {
  overview,
  phone as openPhone,
  runChecks,
  setup,
  shop,
  signInForm,
} from "../tests/support/shop-app.mjs";

await setup("customer", { customer: "Buyer", limit: 10000000 });
// A counter phone with its own receipt book.
async function phone(name, options) {
  const self = await openPhone(name, {
    ...options,
    approved: (who) =>
      setup("book", { book: "BK-" + name, collector: who.uid, start: 1, end: 50 }),
  });
  const { who } = self;
  self.pay = async (rupees) => {
    const dialog = self.page.getByRole("dialog");
    await self.page.getByRole("button", { name: "Record payment", exact: true }).first().click();
    await dialog.getByLabel("Amount (₹)").fill(String(rupees));
    await dialog.getByRole("button", { name: "Save entry" }).click();
    await dialog.waitFor({ state: "hidden" });
  };
  self.receipts = () =>
    Object.values(shop.table("receipts")).filter((r) => r.collector === who.uid);
  self.postedOnce = async (paise) => {
    const deadline = Date.now() + 15000;
    while (!self.receipts().length && Date.now() < deadline)
      await new Promise((ok) => setTimeout(ok, 100));
    // Sync again, so a second copy would have the chance to appear.
    await self.page.evaluate(() => window.dispatchEvent(new Event("online")));
    await new Promise((ok) => setTimeout(ok, 1500));
    assert.deepEqual(self.receipts().map((r) => r.amount), [paise], "receipt posted exactly once");
    assert.equal(
      shop.seen.filter((x) => x.event?.uid === who.uid && x.event.type === "receipt").length,
      1,
      "receipt sent exactly once",
    );
    await self.page.getByText("device entries awaiting").waitFor({ state: "hidden", timeout: 5000 });
  };
  return self;
}

const checks = {
  "an expired sign-in with no signal: the ledger opens, and the receipt posts exactly once": async () => {
    const p = await phone("main");
    await p.expire();
    await p.ctx.setOffline(true);
    await p.open();
    await overview(p.page).waitFor({ timeout: 5000 });
    await p.pay(250);
    await p.page.getByText("Saved on this device").waitFor();
    await p.open();
    await p.page.getByText("1 device entries awaiting").waitFor();
    assert.equal(p.receipts().length, 0);
    assert.equal(await p.page.evaluate(() => window.keptStorage), true, "asked to keep storage");
    await p.ctx.setOffline(false);
    await p.postedOnce(25000);
    await overview(p.page).waitFor();
    assert.deepEqual(p.errors, []);
  },
  "the signal returns before the sign-in can be renewed: the ledger stays open": async () => {
    const p = await phone("slow", { clock: true });
    await p.ctx.setOffline(true);
    await p.pay(300);
    await p.expire();
    let blocked = true;
    await p.ctx.route("**/auth/v1/token*", (route) =>
      blocked ? route.abort("connectionfailed") : route.continue(),
    );
    await p.ctx.setOffline(false);
    // Renewal gives up after 30 seconds and is not tried again for a minute.
    for (let n = 0; n < 8; n++) {
      await p.page.clock.runFor(5000);
      await new Promise((ok) => setTimeout(ok, 150));
    }
    await overview(p.page).waitFor();
    assert.equal(p.receipts().length, 0);
    blocked = false;
    for (let n = 0; n < 20 && !p.receipts().length; n++) {
      await p.page.clock.runFor(5000);
      await new Promise((ok) => setTimeout(ok, 150));
    }
    await p.postedOnce(30000);
    await overview(p.page).waitFor();
    assert(!shop.seen.some((x) => x.status === 403 && x.event?.uid === p.who.uid));
  },
  "signing out with no signal closes the ledger, and it stays closed": async () => {
    const p = await phone("signout");
    await p.expire();
    await p.ctx.setOffline(true);
    await p.open();
    await p.page.getByRole("button", { name: "Open navigation" }).click();
    await p.page.getByRole("button", { name: "Sign out" }).click();
    await signInForm(p.page).waitFor({ timeout: 3000 });
    await p.open();
    await signInForm(p.page).waitFor({ timeout: 3000 });
    assert.equal(await overview(p.page).count(), 0);
  },
  "a refused phone closes, and stays closed with no signal": async () => {
    const p = await phone("refused");
    shop.put("devices", p.who.device, { uid: p.who.uid, active: false });
    await p.page.evaluate(() => window.dispatchEvent(new Event("online")));
    await p.page.getByText("Check shop access").waitFor();
    await p.ctx.setOffline(true);
    await p.open();
    await p.page.getByText("Device ID").waitFor();
    assert.equal(await overview(p.page).count(), 0);
  },
  "a blocked account closes on reconnect; its unsent receipt posts after signing in again": async () => {
    const p = await phone("blocked");
    await p.expire();
    await p.ctx.setOffline(true);
    await p.open();
    await p.pay(400);
    shop.refuseRenewals(p.who.uid);
    await p.ctx.setOffline(false);
    await signInForm(p.page).waitFor();
    assert.equal(p.receipts().length, 0);
    await p.signIn();
    await p.postedOnce(40000);
  },
};
await runChecks(checks);

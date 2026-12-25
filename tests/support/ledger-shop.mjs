// A small shop in memory, for the tests of the ledger rules.
import { emptyData, memoryStore, post } from "../../functions/ledger.js";
export const start = Date.parse("2026-12-07T05:30:00Z");
export const dayOf = (n) => "2026-12-" + String(6 + n).padStart(2, "0");
const week = "2026-12-14";
// A shop with an owner, a deputy, a cashier and a driver. Day 1 is 7 December.
// The settings are the ones a new shop starts with, unless a test asks for others.
export async function shop(settings = {}) {
  let data = emptyData(),
    seq = 0,
    today = 1;
  const who = {};
  for (const role of ["owner", "deputy", "cashier", "driver"]) {
    who[role] = { uid: role, role, device: role + "-phone", shop: "visagam" };
    data.members[role] = { id: role, role, active: true, name: role };
    data.devices[role + "-phone"] = { id: role + "-phone", uid: role, active: true };
  }
  const run = async (type, p = {}, actor = who.owner, opts = {}) => {
    const copy = structuredClone(data),
      event = {
        id: "e" + ++seq, format: 3, type, p, uid: actor.uid, device: actor.device,
        shop: actor.shop, day: dayOf(opts.day ?? today), ...opts.event,
      };
    const result = await post(memoryStore(copy), event, actor, start + (today - 1) * 86400000 + seq * 1000);
    data = copy;
    return { ...result, id: event.id };
  };
  const old = (type, p, actor, event) => run(type, p, actor, { event: { format: 1, offline: true, ...event } });
  await run("policy", { scope: "Pilot", stage: "2", ...settings });
  await run("material", { material: "Sand", unit: "unit", rate: 100000 });
  await run("adjust", { material: "Sand", quantity: 900000, reason: "Count" });
  await run("vehicle", { vehicle: "Tractor", kind: "Tractor", ownership: "Owned" });
  for (const role of ["owner", "cashier", "driver"])
    await run("book", { book: role[0].toUpperCase(), collector: role, start: 1, end: 200 });
  await run("customer", { customer: "Regular", limit: 500000, phone: "9000000000" });
  const slips = { O: 0, C: 0, D: 0 };
  // Money is in paise: a unit of sand is ₹1,000 (100000).
  const bill = (units, p = {}, actor = who.cashier, opts) => {
    const book = actor.role[0].toUpperCase(),
      load = p.load || "L" + (seq + 1);
    return run(
      "sale",
      {
        customer: "New person", newCustomer: true, site: "Site", material: "Sand", unit: "unit",
        quantity: units * 1000, rate: 100000, dueDate: week, load, book,
        ...(p.paid && { serial: ++slips[book] }),
        ...(p.digital && { digitalSerial: ++slips[book], digitalMode: "UPI", bankRef: "UPI-" + seq }),
        ...p,
      },
      actor,
      opts,
    ).then((r) => ({ ...r, load }));
  };
  const cash = (amount, p = {}, actor = who.cashier, opts) => {
    const book = actor.role[0].toUpperCase();
    return run("receipt", { customer: "Regular", mode: "Cash", amount, book, serial: ++slips[book], ...p }, actor, opts);
  };
  const send = (load, opts, actor = who.cashier) =>
    run("trip", { ref: "S" + seq, route: "Godown → customer", vehicle: "Tractor", driver: "driver", material: "Sand", quantity: 1000, load }, actor, opts);
  return {
    who, run, old, bill, cash, send,
    get data() { return data; },
    get drawer() { return data.funds.drawer?.balance || 0; },
    due: (load) => data.loads[load].due,
    receipt: (id) => data.receipts[id],
    goTo: (n) => (today = n),
  };
}

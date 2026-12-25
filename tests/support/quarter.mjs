// A made-up shop after 90 busy days: 20 bills and 15 payments a day. It is built with the
// real rules, so the sizes measured with it are honest.
import { businessDay, emptyData, memoryStore, post } from "../../functions/ledger.js";
export async function quarter({ days = 90, bills = 20, payments = 15, members, devices, end = Date.now() }) {
  const data = emptyData(),
    db = memoryStore(data);
  // The rules look up rows by customer and by bill. An index keeps this quick.
  const found = new Map(),
    at = (t, k, v) => t + "|" + k + "|" + v;
  const store = {
    ...db,
    where: async (t, k, v) =>
      ["loads", "receipts"].includes(t)
        ? [...(found.get(at(t, k, v)) || [])].map((id) => data[t][id]).filter((x) => x[k] === v)
        : db.where(t, k, v),
    set(t, id, row) {
      db.set(t, id, row);
      if (["loads", "receipts"].includes(t))
        for (const k of ["customer", "bill", "bankRef", "target"]) {
          const key = at(t, k, row[k]);
          if (!found.has(key)) found.set(key, new Set());
          found.get(key).add(id);
        }
    },
  };
  Object.assign(data.members, members);
  Object.assign(data.devices, devices);
  const people = Object.values(data.members),
    who = (role) => {
      const m = people.find((x) => x.role === role);
      return { uid: m.id, role, shop: "visagam", device: Object.values(data.devices).find((d) => d.uid === m.id).id };
    };
  const owner = who("owner"), cashier = who("cashier"), driver = who("driver");
  let n = 0, slips = { O: 0, C: 0, D: 0 };
  const run = async (type, p, actor, day, now) => {
    const id = "quarter-" + String(++n).padStart(6, "0") + "-0000-4000-8000-000000000000";
    const r = await post(store, { id, type, p, day, format: 4, uid: actor.uid, device: actor.device, shop: actor.shop, created: now }, actor, now);
    if (r.status !== "posted") throw Error(type + ": " + r.reason);
    return id;
  };
  const first = end - (days - 1) * 86400000, day0 = businessDay(new Date(first));
  await run("policy", { scope: "Pilot", stage: "2" }, owner, day0, first);
  for (const material of ["Sand", "Cement", "Red bricks", "Blue metal"]) {
    await run("material", { material, unit: "unit", rate: 100000 }, owner, day0, first);
    await run("adjust", { material, quantity: 9e9, reason: "Count" }, owner, day0, first);
  }
  await run("vehicle", { vehicle: "Tractor 1", kind: "Tractor", ownership: "Owned" }, owner, day0, first);
  for (let i = 0; i < 150; i++)
    await run("customer", { customer: "Customer number " + i, limit: 5000000, phone: "98765" + String(i).padStart(5, "0") }, owner, day0, first);
  const book = async (role, actor, day, now) => {
    const letter = role[0], number = Math.floor(slips[letter] / 900);
    if (slips[letter] % 900 === 0)
      await run("book", { book: letter + number, collector: actor.uid, start: 1, end: 900 }, owner, day, now);
    return { book: letter + number, serial: (slips[letter]++ % 900) + 1 };
  };
  for (let d = 0; d < days; d++) {
    const now = first + d * 86400000, day = businessDay(new Date(now)),
      due = businessDay(new Date(now + 7 * 86400000));
    for (let i = 0; i < bills; i++) {
      const customer = "Customer number " + ((d * 7 + i * 11) % 150), load = "quarter-load-" + d + "-" + i,
        paid = i % 3 ? { paid: 200000, ...(await book("C", cashier, day, now)) } : { payLater: true };
      await run("sale", {
        customer, site: "Lake Road " + i, load, dueDate: due, material: "Sand", unit: "unit", quantity: 2000, rate: 100000, ...paid,
      }, cashier, day, now + i * 1000);
      if (i % 4 === 0)
        await run("trip", {
          ref: "DS-" + d + "-" + i, route: "Godown → customer", vehicle: "Tractor 1", driver: driver.uid, material: "Sand", quantity: 2000, load,
        }, cashier, day, now + i * 1000);
    }
    for (let i = 0; i < payments; i++) {
      const customer = "Customer number " + ((d * 7 + i * 3 * 11) % 150), actor = i % 5 ? cashier : owner;
      await run("receipt", { customer, mode: i % 4 ? "Cash" : "UPI", amount: 150000, ...(await book(i % 5 ? "C" : "O", actor, day, now)) }, actor, day, now + 60000 + i * 1000);
    }
  }
  return data;
}

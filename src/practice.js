import {
  businessDay,
  emptyData,
  memoryStore,
  post,
} from "../functions/ledger.js";
// The people a visitor can be in the demo.
export const practiceActors = {
  owner: { shop: "practice", uid: "Owner", device: "Counter", role: "owner" },
  cashier: { shop: "practice", uid: "Devi", device: "Billing desk", role: "cashier" },
  driver: { shop: "practice", uid: "Kumar", device: "Tractor phone", role: "driver" },
};
// Raise this when the sample changes, so a saved demo is made again.
export const sampleVersion = 5;
const practiceActor = practiceActors.owner,
  names = { Owner: "Arun", Devi: "Devi", Kumar: "Kumar" };
export async function practiceData() {
  const s = emptyData(),
    db = memoryStore(s);
  const today = businessDay(),
    now = Date.now();
  for (const { uid, role, device } of Object.values(practiceActors)) {
    db.set("members", uid, { role, active: true, name: names[uid] });
    db.set("devices", device, { uid, active: true, expected: true });
  }
  db.set("settings", "shop", { scope: "Pilot", stage: "2", newLimit: 0, payDays: 7 });
  let seq = 0;
  const emit = async (type, p, day = today, actor = practiceActor, format) => {
    const id = "sample-" + String(++seq).padStart(3, "0");
    const at = Math.min(now, Date.parse(day + "T10:00:00+05:30") + seq * 60000);
    await post(
      db,
      {
        id,
        day,
        type,
        format,
        uid: actor.uid,
        shop: actor.shop,
        device: actor.device,
        p,
      },
      actor,
      at,
    );
    return id;
  };
  const older = (n) => businessDay(new Date(now - n * 86400000)),
    first = older(6);
  const people = [
    "Murugan Builders",
    "A. Selvaraj",
    "Sri Sakthi Homes",
    "R. Meenakshi",
    "Pandian Construction",
  ];
  for (const [i, customer] of people.entries())
    await emit(
      "customer",
      // Made-up numbers, so credit does not ask a regular customer for one.
      { customer, limit: 20000000, collector: "Kumar", phone: "900000001" + i },
      first,
    );
  await emit(
    "book",
    { book: "CT", collector: "Owner", start: 1, end: 500 },
    first,
  );
  await emit(
    "book",
    { book: "BD", collector: "Devi", start: 1, end: 500 },
    first,
  );
  await emit(
    "book",
    { book: "DR", collector: "Kumar", start: 101, end: 300 },
    first,
  );
  const catalog = [
    ["M-Sand", "unit", 138000],
    ["Cement", "bag", 39000],
    ["Red bricks", "piece", 850],
    ["P-Sand", "unit", 195000],
    ["20 mm jelly", "unit", 165000],
  ];
  for (const [material, unit, rate] of catalog) {
    await emit("material", { material, unit, rate }, first);
    await emit(
      "opening",
      {
        kind: "Godown stock",
        ref: material + " start",
        subject: material,
        quantity: unit === "piece" ? 10000000 : unit === "bag" ? 500000 : 50000,
        ownerSign: "Practice owner",
        accountant: "Practice accountant",
      },
      first,
    );
  }
  for (const [vehicle, kind] of [
    ["Tractor 01", "Tractor"],
    ["Tipper 02", "Lorry"],
    ["JCB 01", "JCB"],
  ])
    await emit("vehicle", { vehicle, kind, ownership: "Owned" }, first);
  await emit(
    "worker",
    { worker: "Kumar", basis: "Day", rate: 80000, standby: null },
    first,
  );
  await emit(
    "opening",
    {
      kind: "Drawer",
      ref: "Cash start",
      amount: 350000,
      ownerSign: "Practice owner",
      accountant: "Practice accountant",
    },
    first,
  );
  let index = 0,
    serial = 1;
  for (let i = 6; i >= 0; i--) {
    const day = older(i);
    for (let j = 0; j < (i === 0 ? 5 : 2); j++) {
      const customer = people[(index + j) % people.length],
        [material, unit, rate] = catalog[(index + j) % 5],
        quantity = (unit === "piece" ? 500 : unit === "bag" ? 20 : 2) * 1000,
        load = "L-" + (2401 + index),
        bill = "VB-" + (1041 + index);
      const dueDate = businessDay(new Date(now + 7 * 86400000));
      await emit(
        "sale",
        {
          customer,
          site: ["Temple Street", "Lake Road", "Bus Stand"][j % 3],
          material,
          unit,
          quantity,
          rate,
          tax: 0,
          delivery: 25000,
          bill,
          load,
          dueDate,
        },
        day,
      );
      if (j !== 1 || i % 2 === 0) {
        const driver = i === 0 && j === 2,
          actor = driver
            ? practiceActors.driver
            : practiceActor;
        await emit(
          "receipt",
          {
            customer,
            target: load,
            mode: "Cash",
            amount: Math.round(
              ((quantity * rate) / 1000 + 25000) * (j % 2 ? 0.5 : 1),
            ),
            book: driver ? "DR" : "CT",
            serial: driver ? 101 : serial++,
          },
          day,
          actor,
        );
      }
      if (i === 0) {
        const trip = await emit(
          "trip",
          {
            ref: "DS-" + (311 + j),
            route: "Godown → customer",
            material,
            quantity,
            vehicle: j % 2 ? "Tipper 02" : "Tractor 01",
            driver: "Kumar",
            load,
          },
          day,
        );
        if (j < 3)
          await emit(
            "deliver",
            { ref: trip, evidence: "Site supervisor" },
            day,
          );
      }
      index++;
    }
    if (i > 0) {
      await emit("count", { amount: s.funds.drawer.balance }, day);
      await emit("close", { reason: "Training day reconciled" }, day);
    }
  }
  // A cashier's bills on credit and one UPI payment to verify, for the owner to try.
  const cement = {
    newCustomer: true,
    material: "Cement",
    unit: "bag",
    rate: 39000,
    book: "BD",
    dueDate: businessDay(new Date(now + 7 * 86400000)),
  };
  const bill = (p) => emit("sale", { ...cement, ...p }, today, practiceActors.cashier, 3);
  await bill({
    customer: "Ganesan Stores",
    phone: "9000000001",
    site: "Market Street",
    quantity: 40000,
    load: "L-2501",
    paid: 500000,
    serial: 1,
    payLater: true,
  });
  await bill({
    customer: "Valli Homes",
    site: "North Street",
    quantity: 10000,
    bill: "VB-1058",
    load: "L-2502",
    digital: 390000,
    digitalMode: "UPI",
    bankRef: "UPI-SAMPLE-1",
    digitalSerial: 2,
  });
  // Three items on one bill, partly paid.
  await bill({
    customer: "A. Selvaraj",
    newCustomer: false,
    site: "Lake Road",
    bill: "VB-1059",
    material: undefined, unit: undefined, rate: undefined,
    items: [
      { load: "L-2503", material: "Cement", unit: "bag", quantity: 30000, rate: 39000 },
      { load: "L-2504", material: "Red bricks", unit: "piece", quantity: 1000000, rate: 850 },
      { load: "L-2505", material: "M-Sand", unit: "unit", quantity: 2000, rate: 138000 },
    ],
    delivery: 50000,
    paid: 1000000,
    serial: 3,
    payLater: true,
  });
  // Old dues for the Dues page: late, promised, due today, due tomorrow, and no phone number.
  const day = (n) => businessDay(new Date(now + n * 86400000));
  for (const [i, [customer, more, ...owed]] of [
    ["Karthik Traders", {}, [-95, 1200000], [-40, 850000]],
    ["Muthu Constructions", {}, [-12, 1800000]],
    ["Rani Tea Stall", { phone: "" }, [-5, 230000]],
    ["Lakshmi Stores", { lang: "English" }, [0, 640000]],
    ["Anbu Homes", {}, [1, 975000]],
  ].entries()) {
    await emit("customer", { customer, limit: 3000000, phone: "900000002" + i, ...more });
    for (const [n, [due, amount]] of owed.entries())
      await emit("opening", {
        kind: "Customer due",
        ref: `OLD-${i + 1}${n ? "B" : ""}`,
        subject: customer,
        amount,
        dueDate: day(due),
        ownerSign: "Practice owner",
        accountant: "Practice accountant",
      });
  }
  await emit("promise", { customer: "Muthu Constructions", date: day(3), note: "After the site payment" });
  return s;
}

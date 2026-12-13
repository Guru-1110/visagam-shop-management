import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret, defineString } from "firebase-functions/params";
import { allTables, emptyData, post, name, businessDay } from "./ledger.js";
import { createHash } from "node:crypto";
initializeApp();
const db = getFirestore(),
  opts = { region: "asia-south1", maxInstances: 4 };
const smsKey = defineSecret("MSG91_AUTH_KEY"),
  template = defineString("MSG91_RECEIPT_TEMPLATE", { default: "" }),
  backupBucket = defineString("LEDGER_BACKUP_BUCKET", { default: "" });
function shopRef(id) {
  return db.collection("shops").doc(name(id));
}
async function identity(req, reader, allowPending = false) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first");
  const s = shopRef(req.data.shop),
    u = req.auth.uid,
    d = name(req.data.device);
  const [m, v] = await Promise.all([
    reader(s.collection("members").doc(u)),
    reader(s.collection("devices").doc(d)),
  ]);
  if (!m.exists || !m.get("active"))
    throw new HttpsError("permission-denied", "Shop membership is inactive");
  if (!allowPending && (!v.exists || v.get("uid") !== u || !v.get("active")))
    throw new HttpsError("permission-denied", "Device approval required: " + d);
  return { s, actor: { uid: u, shop: s.id, device: d, role: m.get("role") } };
}
// Buffer mutations until all transaction reads finish. Queries include staged writes.
function transactionStore(tx, s) {
  const changed = new Map(),
    cache = new Map();
  const ref = (t, k) => s.collection(t).doc(k);
  const get = async (t, k) => {
    const path = t + "/" + k;
    if (changed.has(path)) return structuredClone(changed.get(path));
    if (!cache.has(path)) {
      const doc = await tx.get(ref(t, k));
      cache.set(path, doc.exists ? { ...doc.data(), id: doc.id } : null);
    }
    return structuredClone(cache.get(path));
  };
  async function list(t, field, value) {
    const collection = s.collection(t);
    const snap = await tx.get(
      field ? collection.where(field, "==", value) : collection,
    );
    const result = new Map(
      snap.docs.map((d) => [d.id, { ...d.data(), id: d.id }]),
    );
    for (const [path, row] of changed)
      if (path.startsWith(t + "/")) result.set(row.id, row);
    return structuredClone(
      [...result.values()].filter((row) => !field || row[field] === value),
    );
  }
  return {
    get,
    all: (t) => list(t),
    where: list,
    set(t, k, v) {
      changed.set(t + "/" + k, { ...v, id: k });
    },
    commit() {
      for (const [path, value] of changed)
        tx.set(s.firestore.doc(s.path + "/" + path), value);
    },
  };
}
export const submitEvent = onCall(opts, async (req) => {
  try {
    return await db.runTransaction(async (tx) => {
      const { s, actor } = await identity(req, (ref) => tx.get(ref));
      const event = req.data.event;
      if (!event || JSON.stringify(event.p).length > 24000)
        throw Error("Invalid event size");
      const store = transactionStore(tx, s);
      const result = await post(store, event, actor);
      store.commit();
      return result;
    });
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw new HttpsError("failed-precondition", e.message);
  }
});
export const referRejected = onCall(opts, async (req) =>
  db.runTransaction(async (tx) => {
    const { s, actor } = await identity(req, (r) => tx.get(r));
    const event = req.data.event;
    if (
      !event ||
      event.shop !== actor.shop ||
      event.uid !== actor.uid ||
      event.device !== actor.device ||
      JSON.stringify(event.p).length > 24000
    )
      throw new HttpsError("permission-denied", "Wrong device entry");
    const ref = s.collection("reviews").doc("device-" + name(event.id)),
      old = await tx.get(ref);
    if (!old.exists)
      tx.create(ref, {
        status: "open",
        type: "device rejection",
        day: businessDay(),
        uid: actor.uid,
        device: actor.device,
        reason: String(event.error || "Device entry requires review").slice(
          0,
          500,
        ),
        p: {
          originalId: event.id,
          type: event.type,
          occurredOn: event.day,
          details: event.p,
        },
      });
    return { id: ref.id };
  }),
);
export const workspace = onCall(opts, async (req) => {
  const { s, actor } = await identity(req, (ref) => ref.get());
  const data = emptyData();
  const staffTables = allTables.filter(
    (t) =>
      t !== "refs" &&
      t !== "evidence" &&
      (actor.role === "owner" ||
        !["messages", "reviews", "wages", "workers", "costs"].includes(t)),
  );
  const driverFilters = {
    trips: ["driver", actor.uid],
    receipts: ["collector", actor.uid],
    books: ["collector", actor.uid],
    events: ["uid", actor.uid],
  };
  const tables =
    actor.role === "driver" ? Object.keys(driverFilters) : staffTables;
  await Promise.all(
    tables.map(async (t) => {
      let query = s.collection(t);
      if (actor.role === "driver") {
        const [key, v] = driverFilters[t];
        query = query.where(key, "==", v);
      }
      if (t === "events" && actor.role !== "driver")
        query = query.orderBy("at", "desc").limit(250);
      if (t === "events" && actor.role === "cashier")
        query = s.collection(t).where("uid", "==", actor.uid).limit(250);
      const snap = await query.get();
      for (const doc of snap.docs) {
        const row = doc.data();
        if (t === "funds" && doc.id === "drawer" && actor.role === "cashier")
          continue;
        if (
          t === "days" &&
          actor.role === "cashier" &&
          row.status !== "final"
        ) {
          delete row.expected;
          delete row.variance;
        }
        if (t === "customers" && actor.role !== "owner") delete row.phone;
        data[t][doc.id] = { ...row, id: doc.id };
      }
    }),
  );
  if (actor.role === "driver") {
    const assignments = await Promise.all([
      s.collection("customers").where("collector", "==", actor.uid).get(),
      s
        .collection("customers")
        .where("collectors", "array-contains", actor.uid)
        .get(),
    ]);
    for (const snap of assignments)
      for (const doc of snap.docs)
        data.customers[doc.id] = {
          id: doc.id,
          name: doc.get("name") || doc.id,
        };
    const me = await s.collection("funds").doc(actor.uid).get();
    if (me.exists) data.funds[actor.uid] = { ...me.data(), id: actor.uid };
    const meDevice = await s.collection("devices").doc(actor.device).get();
    data.devices[actor.device] = { ...meDevice.data(), id: actor.device };
    // Only the customer and load details on assigned runs are exposed to this driver.
    for (const trip of Object.values(data.trips)) {
      if (!trip.load) continue;
      const load = await s.collection("loads").doc(trip.load).get();
      if (load.exists) {
        const l = load.data();
        data.loads[load.id] = {
          id: load.id,
          customer: l.customer,
          site: l.site,
          material: l.material,
          quantity: l.quantity,
          unit: l.unit,
          bill: l.bill,
          due: l.due,
          total: l.total,
          day: l.day,
        };
        if (!data.customers[l.customer]) {
          const c = await s.collection("customers").doc(l.customer).get();
          data.customers[l.customer] = {
            id: l.customer,
            name: c.get("name") || l.customer,
          };
        }
      }
    }
  }
  return { actor, data };
});
export const readEvidence = onCall(opts, async (req) => {
  const { s, actor } = await identity(req, (r) => r.get());
  const doc = await s.collection("evidence").doc(name(req.data.ref)).get();
  if (!doc.exists || (actor.role === "driver" && doc.get("uid") !== actor.uid))
    throw new HttpsError("permission-denied", "Attachment unavailable");
  return doc.data();
});
export const staffAccess = onCall(opts, async (req) =>
  db.runTransaction(async (tx) => {
    const { s, actor } = await identity(req, (r) => tx.get(r));
    if (actor.role !== "owner")
      throw new HttpsError("permission-denied", "Owner only");
    const { kind, id, uid, role, active } = req.data;
    name(id);
    if (typeof active !== "boolean")
      throw new HttpsError("invalid-argument", "Choose access status");
    if (kind === "member") {
      if (!["driver", "cashier", "deputy"].includes(role) || id === actor.uid)
        throw Error("Invalid role assignment");
      const member = await tx.get(s.collection("members").doc(id));
      if (member.get("role") === "owner") throw Error("Owner protected");
      if (role === "deputy" && active) {
        const deputies = await tx.get(
          s.collection("members").where("role", "==", "deputy"),
        );
        if (deputies.docs.some((d) => d.id !== id && d.get("active")))
          throw Error("One active deputy allowed");
      }
      tx.set(s.collection("members").doc(id), { id, role, active });
    } else if (kind === "device") {
      name(uid);
      if (id === actor.device && !active)
        throw Error("Use another owner device");
      const m = await tx.get(s.collection("members").doc(uid));
      if (!m.get("active")) throw Error("Active member needed");
      const d = await tx.get(s.collection("devices").doc(id));
      if (d.exists && d.get("uid") !== uid)
        throw Error("Device belongs to another login");
      tx.set(
        s.collection("devices").doc(id),
        { id, uid, active, expected: true },
        { merge: true },
      );
    } else throw Error("Invalid access change");
    tx.set(s.collection("accessHistory").doc(), {
      actor: actor.uid,
      kind,
      id,
      uid: uid || id,
      role: role || "",
      active,
      at: Date.now(),
    });
    return { ok: true };
  }),
);
export const sendReceipts = onSchedule(
  { ...opts, schedule: "every 5 minutes", secrets: [smsKey] },
  async () => {
    if (!template.value()) return;
    // Provider acceptance and delivery are separate. Never automatically resend on an ambiguous result.
    const submitted = await db
      .collectionGroup("messages")
      .where("status", "==", "submitted")
      .limit(30)
      .get();
    for (const item of submitted.docs) {
      const msg = item.data(),
        age = Date.now() - msg.submittedAt;
      if (age > 2 * 86400000) {
        await item.ref.update({
          status: "failed",
          reason: "Delivery unconfirmed. Check provider log before retrying.",
        });
        continue;
      }
      const params = new URLSearchParams({
        requestId: msg.providerId,
        startDate: businessDay(new Date(msg.submittedAt)),
        endDate: businessDay(),
        fields: "status,requestId,failureReason",
      });
      const res = await fetch(
        "https://control.msg91.com/api/v5/report/logs/p/sms?" + params,
        {
          method: "POST",
          headers: { authkey: smsKey.value(), accept: "application/json" },
          signal: AbortSignal.timeout(10000),
        },
      );
      if (res.ok) {
        const rows = (await res.json()).data;
        const report =
          Array.isArray(rows) &&
          rows.find((r) => r.requestId === msg.providerId);
        if (report?.status === "Delivered")
          await item.ref.update({
            status: "delivered",
            deliveryAt: Date.now(),
          });
        else if (
          report &&
          ["Failed", "Rejected", "Undelivered", "Expired"].includes(
            report.status,
          )
        )
          await item.ref.update({
            status: "failed",
            reason: String(report.failureReason || report.status).slice(0, 200),
          });
      }
    }
    const sending = await db
      .collectionGroup("messages")
      .where("status", "==", "sending")
      .limit(50)
      .get();
    for (const item of sending.docs)
      if (Date.now() - item.get("attemptAt") > 900000)
        await item.ref.update({
          status: "failed",
          reason: "Interrupted send. Check provider history before retrying.",
        });
    const pending = await db
      .collectionGroup("messages")
      .where("status", "==", "queued")
      .limit(50)
      .get();
    for (const snap of pending.docs) {
      const msg = await db.runTransaction(async (tx) => {
        const d = await tx.get(snap.ref);
        if (d.get("status") !== "queued") return null;
        tx.update(d.ref, {
          status: "sending",
          attempts: (d.get("attempts") || 0) + 1,
          attemptAt: Date.now(),
        });
        return d.data();
      });
      if (!msg) continue;
      try {
        const phone = msg.phone.replace(/^\+/, "");
        const res = await fetch("https://control.msg91.com/api/v5/flow/", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authkey: smsKey.value(),
          },
          body: JSON.stringify({
            template_id: template.value(),
            recipients: [
              {
                mobiles: phone.length === 10 ? "91" + phone : phone,
                receipt: msg.receipt,
                amount: (msg.amount / 100).toFixed(2),
              },
            ],
          }),
          signal: AbortSignal.timeout(12000),
        });
        const response = await res.json();
        if (!res.ok || response.type !== "success")
          throw Error("Provider did not accept receipt");
        await snap.ref.update({
          status: "submitted",
          providerId: String(response.message || ""),
          submittedAt: Date.now(),
        });
      } catch {
        await snap.ref.update({
          status: "failed",
          reason: "Verify provider history before retrying",
        });
      }
    }
  },
);
export const backupLedger = onSchedule(
  {
    ...opts,
    schedule: "25 23 * * *",
    timeZone: "Asia/Kolkata",
    timeoutSeconds: 540,
  },
  async () => {
    if (!backupBucket.value())
      throw Error("Configure the separate backup bucket");
    const shops = await db.collection("shops").listDocuments();
    for (const s of shops) {
      const rows = emptyData();
      for (const table of [...allTables, "accessHistory"]) {
        rows[table] = {};
        const snap = await s.collection(table).get();
        for (const d of snap.docs) rows[table][d.id] = d.data();
      }
      const text = JSON.stringify({ version: 1, shop: s.id, rows });
      const path = s.id + "/" + businessDay() + "-" + Date.now() + ".json";
      await getStorage()
        .bucket(backupBucket.value())
        .file(path)
        .save(text, {
          resumable: false,
          metadata: {
            contentType: "application/json",
            metadata: {
              sha256: createHash("sha256").update(text).digest("hex"),
            },
          },
        });
      await s
        .collection("settings")
        .doc("backup")
        .set({ at: Date.now(), path });
    }
  },
);

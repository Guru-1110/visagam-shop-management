import {
  businessDay,
  deliveryStop,
  emptyData,
  billItems,
  memoryStore,
  post,
  saleTotal,
  slipUsed,
  viewFor,
} from "../functions/ledger.js";
import { practiceData, practiceActors, sampleVersion } from "./practice.js";
import { deliveryFor } from "./bills.js";
import { mergeView } from "./sync.js";
// The public demo never connects to a shop, whatever settings were present when it was built.
export const sharedSite = import.meta.env.MODE !== "demo" && Boolean(import.meta.env.VITE_SUPABASE_URL || import.meta.env.VITE_FIREBASE_PROJECT_ID);
export const live = sharedSite && location.hash !== "#practice";
export const freeShared = live && Boolean(import.meta.env.VITE_SUPABASE_URL);

// The free service has no SMS, so practice does not show it either.
export const hasSms = live && !freeShared;
const shop = import.meta.env.VITE_SHOP_ID || "visagam";
export const freshSample = "Fresh sample data is ready. Earlier demo entries were cleared.";
let database,
  cloud,
  session,
  listener = () => {},
  cache,
  lastError = "",
  retry,
  stopWaiting = () => {};
function openDb() {
  if (!database)
    database = new Promise((resolve, reject) => {
      const r = indexedDB.open("visagam-fresh-v1", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("workspaces");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  return database;
}
async function io(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "workspaces",
      value === undefined ? "readonly" : "readwrite",
    );
    const s = tx.objectStore("workspaces");
    const r = value === undefined ? s.get(key) : s.put(value, key);
    tx.oncomplete = () => resolve(r.result);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}
// Practice has one sample ledger, shared by the owner, the cashier and the driver.
const key = (a) =>
  !live ? "practice|Owner|Counter" :
  (freeShared ? import.meta.env.VITE_SUPABASE_URL + "|" : "") +
  [a.shop, a.uid, a.device].join("|");
let serial = Promise.resolve();
function lock(id, fn) {
  if (navigator.locks) return navigator.locks.request("visagam:" + id, fn);
  const task = serial.then(fn);
  serial = task.catch(() => {});
  return task;
}
const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("visagam-ledger")
    : null;
if (channel)
  channel.onmessage = async (e) => {
    if (session && e.data === key(session)) {
      const value = await io(e.data);
      cache = live ? value : await practiceView(value);
      listener();
    }
  };
export const snapshot = () => ({ session, cache, live, lastError });
export function subscribe(fn) {
  listener = fn;
  return () => {
    listener = () => {};
  };
}
export function deviceFor(uid) {
  const entry = "visagam-device-" + uid;
  let device = localStorage.getItem(entry);
  if (!device) {
    device = crypto.randomUUID();
    localStorage.setItem(entry, device);
  }
  return device;
}
export async function firebaseClient() {
  if (!sharedSite) throw Error("The demo has no server");
  if (!cloud) {
    cloud = (async () => {
      if (freeShared) return (await import("./freeClient.js")).freeClient();
      const [{ initializeApp }, authApi, fnsApi] = await Promise.all([
        import("firebase/app"),
        import("firebase/auth"),
        import("firebase/functions"),
      ]);
      const app = initializeApp({
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
        appId: import.meta.env.VITE_FIREBASE_APP_ID,
      });
      const auth = authApi.getAuth(app),
        fns = fnsApi.getFunctions(app, "asia-south1");
      if (import.meta.env.VITE_USE_EMULATORS === "true") {
        authApi.connectAuthEmulator(auth, "http://127.0.0.1:9099", {
          disableWarnings: true,
        });
        fnsApi.connectFunctionsEmulator(fns, "127.0.0.1", 5001);
      }
      return {
        auth,
        authApi,
        call: (n, p) =>
          fnsApi
            .httpsCallable(
              fns,
              n,
            )(p)
            .then((r) => r.data),
      };
    })();
  }
  return cloud;
}
async function save(value) {
  const k = key(value.actor);
  await io(k, value);
  const shown = live ? value : await practiceView(value);
  if (session && key(session) === k) {
    cache = value.revoked ? null : shown;
    listener();
  }
  channel?.postMessage(k);
}
async function openLedger(uid) {
  const actor = { shop, uid, device: deviceFor(uid) };
  cache = null;
  session = actor;
  lastError = "";
  listener();
  const workspace = await io(key(actor));
  if (session !== actor) return;
  // A ledger saved by an older app does not have the newer tables yet.
  cache = workspace && !workspace.revoked
    ? { ...workspace, data: { ...emptyData(), ...workspace.data } }
    : null;
  if (cache) session = cache.actor;
  listener();
}
function closeLedger() {
  cache = null;
  session = null;
  lastError = "";
  listener();
}
// Shows the sample ledger as the server would send it to the chosen person.
const practiceView = async (value) => ({
  ...value,
  queue: value.queue.filter((x) => x.uid === session.uid),
  data: await viewFor(memoryStore(value.data), session),
});
// Each tab can be a different person. They all share the same sample ledger.
const roleKey = "visagam-practice-role";
export async function showAs(role) {
  sessionStorage.setItem(roleKey, role);
  session = practiceActors[role];
  cache = await practiceView(await io(key(session)));
  listener();
}
// The sample data is dated from today, so yesterday's is replaced.
// Returns true when the data was replaced.
export function refreshPractice(again = false) {
  return lock(key(session), async () => {
    const value = await io(key(session)),
      started = Date.now();
    if (!again && value?.sample === sampleVersion && businessDay(new Date(value.started)) === businessDay()) {
      cache ||= await practiceView(value);
      return false;
    }
    await save({
      actor: practiceActors.owner,
      data: await practiceData(),
      queue: [],
      started,
      sample: sampleVersion,
      updated: started,
    });
    return true;
  });
}
export const practiceEvidence = async (id) => (await io(key(session))).data.evidence[id];
export async function init() {
  if (!live) {
    session = practiceActors[sessionStorage.getItem(roleKey)] || practiceActors.owner;
    await refreshPractice();
    listener();
    void sync();
    // A phone can keep the page open overnight.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) void refreshPractice();
    });
    return;
  }
  // Ask the browser not to clear entries that are still waiting to be sent.
  void navigator.storage?.persist?.().catch(() => {});
  if (freeShared) {
    // Open the ledger of the person already signed in, without waiting for the network.
    const uid = (await import("./freeClient.js")).savedUser();
    if (uid) await openLedger(uid);
    // A renewal that fails now would delay the next one by a minute after the signal returns.
    if (uid && !navigator.onLine)
      await new Promise((ok) => {
        window.addEventListener("online", ok, { once: true });
        stopWaiting = ok;
      });
  }
  const { auth, authApi } = await firebaseClient();
  authApi.onAuthStateChanged(auth, async (user) => {
    if (!user) return closeLedger();
    if (session?.uid !== user.uid) await openLedger(user.uid);
    await sync();
  });
}
export async function login(email, password) {
  const { auth, authApi } = await firebaseClient();
  await authApi.signInWithEmailAndPassword(auth, email, password);
}
export async function logout() {
  closeLedger();
  if (freeShared) (await import("./freeClient.js")).forgetUser();
  const { auth, authApi } = await firebaseClient();
  await authApi.signOut(auth);
  stopWaiting();
}
const offlineTypes = [
  "sale",
  "receipt",
  "handover",
  "payout",
  "deliver",
  "trip",
  "discrepancy",
  "count",
  "wage",
  "markBook",
  "submitDevice",
  "printed",
  "reminder",
];
export function nextReceipt(value, book) {
  const b = value?.data.books[book];
  if (!b) return null;
  let last = Math.max(b.start - 1, b.last, value.slipCounters?.[book] || 0);
  for (const { p } of value.queue)
    if (p.book === book) last = Math.max(last, p.serial || 0, p.digitalSerial || 0);
  return last < b.end ? last + 1 : null;
}
const unpaidOn = (p) => saleTotal(p) - (p.paid || 0) - (p.digital || 0);
function localCheck(data, queue, e) {
  if (e.type === "sale" && e.offline) {
    const p = e.p,
      amount = unpaidOn(p);
    // Without reserved credit the bill is decided when it is sent. Reserved credit only counts
    // when the owner wants to be asked.
    if (data.settings.shop?.askOwner && amount > 0 && (p.reserve || !p.payLater)) {
      const r = data.reservations[p.reserve],
        prior = queue
          .filter(
            (x) =>
              x.type === "sale" &&
              x.p.reserve === p.reserve &&
              x.state !== "rejected",
          )
          .reduce((s, x) => s + unpaidOn(x.p), 0);
      if (
        !r ||
        r.device !== e.device ||
        r.day !== e.day ||
        r.customer !== p.customer ||
        amount > r.remaining - prior
      )
        throw Error("Insufficient offline credit allowance");
    }
  }
  const load = e.type === "trip" && e.offline && data.loads[e.p.load];
  const stop = load && deliveryStop(deliveryFor(data, load));
  if (stop) throw Error(stop);
  if (e.type === "trip" && e.offline && e.p.route === "Godown → customer") {
    const r = data.stockHolds[e.p.reserve];
    const used = queue
      .filter(
        (x) =>
          x.type === "trip" &&
          x.p.reserve === e.p.reserve &&
          x.state !== "rejected",
      )
      .reduce((n, x) => n + x.p.quantity, 0);
    if (
      !r ||
      r.device !== e.device ||
      r.day !== e.day ||
      r.material !== e.p.material ||
      r.remaining - used < e.p.quantity
    )
      throw Error("Insufficient offline stock reservation");
  }
  const p = e.p,
    b = data.books[p.book],
    slips = (x) => [x.p.serial, x.p.digitalSerial].filter(Boolean);
  if (takesMoney(e.type, p))
    for (const serial of slips(e))
      if (
        !b ||
        b.collector !== e.uid ||
        serial < b.start ||
        serial > b.end ||
        slipUsed(b, serial) ||
        queue.some(
          (x) => x.p.book === p.book && slips(x).includes(serial) && x.state !== "rejected",
        )
      )
        throw Error("Check the assigned receipt book and unused slip number");
}
const takesMoney = (type, p) =>
  type === "receipt" || (["sale", "jcb"].includes(type) && (p.paid > 0 || p.digital > 0));
// Returns when the entry is saved. With wait, it first gives the server a moment to post it.
export async function submit(type, p, day = businessDay(), attachment = null, wait = true) {
  if (!session || !cache) throw Error("Open an authorised workspace first");
  if (!live && (await refreshPractice())) throw Error(freshSample);
  const a = { ...session },
    id = crypto.randomUUID();
  const offline = !navigator.onLine;
  if (offline && !offlineTypes.includes(type))
    throw Error("This action requires a connection");
  const event = {
    id,
    type,
    p,
    // Tells the server which app made the entry. Entries saved by older apps have no format.
    // 2: names were chosen from lists. 3: the bill form asks for payment or "Pay later".
    // 4: the JCB form asks for it too, and a bill can have several items.
    format: 4,
    day,
    shop: a.shop,
    uid: a.uid,
    device: a.device,
    offline,
    attachment,
    created: Date.now(),
  };
  let result;
  let issued;
  await lock(key(a), async () => {
    const value = await io(key(a));
    if (takesMoney(type, p)) {
      const book = value.data.books[p.book];
      if (!book) throw Error("Assign a receipt book with unused numbers first");
      if (book.issuingDevice && book.issuingDevice !== a.device)
        throw Error("Choose this device’s receipt book");
      if (live && offline && !book.issuingDevice)
        throw Error("Connect once to activate this receipt book");
      event.p = { ...p, automatic: true };
      // Cash and bank money on one bill are two receipts, each with its own number.
      const kinds = type === "receipt" ? ["serial"] : [p.paid && "serial", p.digital && "digitalSerial"];
      issued = [];
      for (const kind of kinds.filter(Boolean)) {
        const serial = nextReceipt(value, p.book);
        if (serial == null) throw Error("Assign a receipt book with unused numbers first");
        event.p[kind] = serial;
        value.slipCounters = { ...value.slipCounters, [p.book]: serial };
        issued.push(p.book + "-" + serial);
      }
    }
    localCheck(value.data, value.queue, event);
    if (
      type === "submitDevice" &&
      value.queue.some((x) => x.state === "rejected")
    )
      throw Error("Resolve rejected device entries before signing off");
    if (!live && !offline) {
      result = await post(memoryStore(value.data), event, a);
      value.updated = Date.now();
      await save(value);
    } else {
      value.queue.push(event);
      await save(value);
    }
  });
  if (live && !offline && !wait) void sync();
  else if (live && !offline) {
    // The entry is already saved, so a weak signal must not hold up the counter.
    await Promise.race([sync(), new Promise((ok) => setTimeout(ok, 8000))]);
    const after = await io(key(a));
    const item = after.queue.find((x) => x.id === id);
    if (item?.state === "rejected") throw Error(item.error);
    result = after.data.events[id] || (!item ? { status: "posted" } : null);
  }
  const load = billItems(p)[0].load,
    made = ["sale", "jcb"].includes(type) && cache?.actor.uid === a.uid,
    bill = made ? cache.data.loads[load]?.bill : null;
  return { ...(result || { status: "queued" }), id, ref: p.ref, load, receiptNumber: issued?.join(", "), bill };
}
// Practice has no server. Entries made with no signal wait, and post when the signal is back.
const sendPractice = () =>
  lock(key(session), async () => {
    const value = await io(key(session)),
      waiting = value?.queue.filter((x) => x.state !== "rejected") || [];
    for (const event of waiting) {
      const data = structuredClone(value.data),
        actor = Object.values(practiceActors).find((x) => x.uid === event.uid);
      try {
        await post(memoryStore(data), event, actor);
        value.data = data;
        value.queue = value.queue.filter((x) => x !== event);
      } catch (e) {
        Object.assign(event, { state: "rejected", error: e.message });
      }
    }
    if (waiting.length) await save({ ...value, updated: Date.now() });
  });
export async function sync() {
  if (!session || !navigator.onLine) return;
  if (!live) return sendPractice();
  const a = { ...session },
    k = key(a);
  const { call, ready } = await firebaseClient();
  // Without a renewed sign-in the server would refuse. Keep the ledger open and try again soon.
  if (ready && !(await ready())) {
    if (!session || key(session) !== k) return;
    lastError = "Waiting for the connection to the shop";
    listener();
    clearTimeout(retry);
    retry = setTimeout(sync, 5000);
    return;
  }
  await lock(k, async () => {
    try {
      let value = await io(k);
      // The stamp says how much this phone already has, so the answer holds only what is new.
      const getView = async () => {
        const updated = Date.now(),
          answer = await call("workspace", { shop: a.shop, device: a.device, stamp: value?.stamp ?? null });
        return { ...mergeView(value, answer), updated };
      };
      if (!value) value = { ...(await getView()), queue: [] };
      for (const event of value.queue.slice()) {
        if (event.state === "rejected") continue;
        try {
          const { state, error, ...clean } = event;
          await call("submitEvent", {
            shop: a.shop,
            device: a.device,
            event: clean,
          });
          value.queue = value.queue.filter((x) => x.id !== event.id);
          await save(value);
        } catch (e) {
          if (
            ![
              "functions/failed-precondition",
              "functions/invalid-argument",
            ].includes(e.code)
          )
            throw e;
          event.state = "rejected";
          event.error = e.message;
          await save(value);
        }
      }
      // The records are as new as the moment they were asked for, not the moment they arrived.
      const view = await getView();
      if (session && key(session) === k) session = view.actor;
      lastError = "";
      await save({ ...value, ...view, revoked: false });
    } catch (e) {
      if (!session || key(session) !== k) return;
      lastError = e.message;
      if (
        e.code === "functions/permission-denied" &&
        session &&
        key(session) === k
      ) {
        const prior = await io(k);
        if (prior) await io(k, { ...prior, revoked: true });
        if (!session || key(session) !== k) return;
        cache = null;
        session = { shop: a.shop, uid: a.uid, device: a.device };
      }
      listener();
    }
  });
}
// Gets the newest records. A weak signal gets some time, but not for ever.
export const refresh = () =>
  Promise.race([sync(), new Promise((ok) => setTimeout(ok, 20000))]);
export async function changeAccess(payload) {
  const { call } = await firebaseClient();
  await call("staffAccess", {
    shop: session.shop,
    device: session.device,
    ...payload,
  });
  await sync();
}
export async function referEntry(id) {
  const a = { ...session },
    k = key(a);
  await lock(k, async () => {
    const value = await io(k),
      event = value.queue.find((e) => e.id === id && e.state === "rejected");
    if (!event) throw Error("Select a rejected entry");
    const { call } = await firebaseClient();
    await call("referRejected", { shop: a.shop, device: a.device, event });
    value.queue = value.queue.filter((e) => e.id !== id);
    await save(value);
  });
  await sync();
}
export async function exportQueue() {
  return (await io(key(session)))?.queue || [];
}
window.addEventListener("online", () => void sync());

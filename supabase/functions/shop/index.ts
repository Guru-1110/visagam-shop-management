import postgres from "npm:postgres@3.4.7";
import {
  allTables,
  emptyData,
  name,
  post,
  businessDay,
  sameName,
} from "../_shared/ledger.js";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, {
  prepare: false,
  max: 1,
});
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Content-Type": "application/json",
};
function deny() {
  throw new Error("Access denied");
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  try {
    const userResponse = await fetch(
      Deno.env.get("SUPABASE_URL") + "/auth/v1/user",
      {
        headers: {
          Authorization: req.headers.get("Authorization") || "",
          apikey: Deno.env.get("SUPABASE_ANON_KEY")!,
        },
      },
    );
    if (!userResponse.ok) {
      // An expired sign-in can be renewed. It must not look like a refused device,
      // because the app closes its ledger when a device is refused.
      if ([401, 403].includes(userResponse.status))
        return Response.json(
          { error: "Sign-in expired" },
          { headers, status: 401 },
        );
      throw Error("Authentication service unavailable");
    }
    const uid = (await userResponse.json()).id;
    const { method, payload: p } = await req.json(),
      shop = name(p.shop),
      device = name(p.device);
    const result = await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${shop},0))`;
      const get = async (t, k) =>
        (
          await tx`select body from visagam.records where shop=${shop} and category=${t} and id=${k}`
        )[0]?.body;
      const member = await get("members", uid),
        hardware = await get("devices", device);
      if (!member?.active || !hardware?.active || hardware.uid !== uid) deny();
      const actor = { shop, device, uid, role: member.role },
        changed = new Map();
      const list = async (t, field?, value?) => {
        const records = field
          ? await tx`select id,body from visagam.records where shop=${shop} and category=${t} and body->>${field}=${String(value)}`
          : await tx`select id,body from visagam.records where shop=${shop} and category=${t}`;
        const rows = new Map(records.map((r) => [r.id, r.body]));
        for (const row of changed.values())
          if (row.t === t) rows.set(row.id, row.body);
        return [...rows.values()].filter((x) => !field || x[field] === value);
      };
      const db = {
        get: async (t, k) =>
          changed.get(t + "/" + k)?.body ?? (await get(t, k)),
        where: list,
        all: (t) => list(t),
        set: (t, id, v) =>
          changed.set(t + "/" + id, { t, id, body: { ...v, id } }),
      };
      let out;
      if (method === "submitEvent") {
        if (
          JSON.stringify(p.event.p).length > 24000 ||
          p.event.p.sms ||
          p.event.type === "messageRetry"
        )
          throw Error("Invalid entry or unsupported SMS request");
        out = await post(db, p.event, actor);
      } else if (method === "workspace") {
        const data = emptyData();
        for (const t of allTables) {
          if (["refs", "evidence", "messages"].includes(t)) continue;
          // A cashier pays wages, so they choose a worker but do not see rates or dues.
          if (t === "workers" && actor.role === "cashier") {
            for (const { id } of await list(t)) data.workers[id] = { id };
            continue;
          }
          if (
            actor.role !== "owner" &&
            ["reviews", "wages", "workers", "costs"].includes(t)
          )
            continue;
          if (
            actor.role === "driver" &&
            ![
              "trips",
              "receipts",
              "books",
              "funds",
              "devices",
              "members",
              "events",
              "customers",
            ].includes(t)
          )
            continue;
          for (const row of await list(t)) {
            if (actor.role === "driver") {
              const allowed =
                t === "customers"
                  ? row.collector === uid || row.collectors?.includes(uid)
                  : t === "devices"
                    ? row.id === device
                    : ["funds", "members"].includes(t)
                      ? row.id === uid
                      : t === "trips"
                        ? row.driver === uid
                        : t === "events"
                          ? row.uid === uid
                          : row.collector === uid;
              if (!allowed) continue;
              if (t === "customers") {
                data.customers[row.id] = { id: row.id, name: row.name };
                continue;
              }
            }
            if (
              actor.role === "cashier" &&
              ((t === "funds" && row.id === "drawer") ||
                (t === "events" && row.uid !== uid))
            )
              continue;
            if (actor.role !== "owner") {
              if (t === "customers") delete row.phone;
              if (t === "events") {
                delete row.fingerprint;
                if (row.p) delete row.p.phone;
              }
            }
            data[t][row.id] = row;
          }
        }
        if (actor.role === "driver") {
          // The app hides the trips page until it knows the shop has reached that stage.
          const { stage } = (await get("settings", "shop")) || {};
          data.settings.shop = { id: "shop", stage };
          for (const trip of Object.values(data.trips)) {
            if (!trip.load) continue;
            const load = await get("loads", trip.load);
            if (load) {
              data.loads[load.id] = Object.fromEntries(
                [
                  "id",
                  "customer",
                  "site",
                  "material",
                  "quantity",
                  "unit",
                  "bill",
                  "due",
                  "total",
                  "day",
                ].map((k) => [k, load[k]]),
              );
              const c = await get("customers", load.customer);
              if (c) data.customers[c.id] = { id: c.id, name: c.name };
            }
          }
        }
        out = { actor, data };
      } else if (method === "backup") {
        if (actor.role !== "owner") deny();
        out = await tx`select shop, category, id, body from visagam.records
          where shop=${shop} order by category, id`;
      } else if (method === "staffAccess") {
        if (actor.role !== "owner" || typeof p.active !== "boolean") deny();
        const id = name(p.id);
        // Older apps send no name, so keep the saved one.
        const title = async (table, prior) => {
          if (p.name == null) return prior?.name;
          const chosen = name(p.name, "Name");
          if (
            (await list(table)).some(
              (x) => x.active && x.id !== id && sameName(x.name ?? "", chosen),
            )
          )
            throw Error("That name is already in use");
          return chosen;
        };
        const member = await get("members", id);
        if (p.kind === "member" && member?.role === "owner") {
          // An owner's access cannot be changed here, only their name.
          if (p.name == null) deny();
          db.set("members", id, {
            ...member,
            name: await title("members", member),
          });
        } else if (p.kind === "member") {
          if (!["driver", "deputy", "cashier"].includes(p.role) || id === uid)
            deny();
          if (
            p.active &&
            p.role === "deputy" &&
            (await list("members", "role", "deputy")).some(
              (x) => x.active && x.id !== id,
            )
          )
            throw Error("One active deputy allowed");
          db.set("members", id, {
            ...member,
            role: p.role,
            active: p.active,
            name: await title("members", member),
          });
        } else if (p.kind === "device") {
          if (
            !(await get("members", name(p.uid)))?.active ||
            (id === device && !p.active)
          )
            deny();
          const prior = await get("devices", id);
          if (prior && prior.uid !== p.uid) deny();
          db.set("devices", id, {
            ...prior,
            uid: p.uid,
            expected: true,
            active: p.active,
            name: await title("devices", prior),
          });
        } else deny();
        db.set("accessHistory", crypto.randomUUID(), {
          actor: uid,
          target: id,
          change: p,
          at: Date.now(),
        });
        out = { ok: true };
      } else if (method === "readEvidence") {
        out = await get("evidence", name(p.ref));
        if (!out || (actor.role === "driver" && out.uid !== uid)) deny();
      } else if (method === "referRejected") {
        const e = p.event;
        if (e.uid !== uid || e.device !== device || e.shop !== shop) deny();
        const id = "device-" + name(e.id);
        if (!(await get("reviews", id)))
          db.set("reviews", id, {
            uid,
            device,
            day: businessDay(),
            status: "open",
            type: "device rejection",
            reason: String(e.error).slice(0, 500),
            p: e.p,
          });
        out = { id };
      } else deny();
      for (const { t, id, body } of changed.values())
        await tx`insert into visagam.records (shop,category,id,body) values (${shop},${t},${id},${tx.json(body)}) on conflict (shop,category,id) do update set body=excluded.body`;
      return out;
    });
    return Response.json(result, { headers });
  } catch (e) {
    const forbidden = e.message === "Access denied",
      transient =
        e instanceof TypeError ||
        e.name === "PostgresError" ||
        e.code ||
        e.message === "Authentication service unavailable";
    return Response.json(
      {
        error: forbidden
          ? "Shop membership or device approval required"
          : transient
            ? "Server unavailable; retry sync"
            : e.message,
      },
      { headers, status: forbidden ? 403 : transient ? 503 : 422 },
    );
  }
});

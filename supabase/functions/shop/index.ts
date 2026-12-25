import postgres from "npm:postgres@3.4.7";
import {
  name,
  post,
  businessDay,
  changesFor,
  sameName,
  viewFor,
  viewVersion,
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
          // A list of 500 customers is longer than any other entry.
          JSON.stringify(p.event.p).length >
            (p.event.type === "importCustomers" ? 200000 : 24000) ||
          p.event.p.sms ||
          p.event.type === "messageRetry"
        )
          throw Error("Invalid entry or unsupported SMS request");
        out = await post(db, p.event, actor);
      } else if (method === "workspace") {
        // Older apps send no stamp and always get everything.
        if (!("stamp" in p))
          out = { actor, data: await viewFor(db, actor, { compact: false }) };
        else {
          // The stamp names this database, what this role may see, and the last change sent.
          const [now] =
            await tx`select (select id from visagam.epoch) as epoch, (select coalesce(max(rev),0) from visagam.records where shop=${shop})::text as rev`;
          const known = [now.epoch, viewVersion, actor.role].join(":") + ":",
            since = String(p.stamp).startsWith(known)
              ? String(p.stamp).slice(known.length)
              : "";
          if (/^\d{1,18}$/.test(since) && BigInt(since) <= BigInt(now.rev)) {
            const rows =
              await tx`select category as t, body from visagam.records where shop=${shop} and rev > ${since}::bigint order by rev`;
            out = { actor, changes: await changesFor(db, actor, rows) };
          } else out = { actor, data: await viewFor(db, actor) };
          out.stamp = known + now.rev;
        }
      } else if (method === "backup") {
        if (actor.role !== "owner") deny();
        out = await tx`select shop, category, id, body from visagam.records
          where shop=${shop} order by category, id`;
        // The owner sees when they last downloaded one.
        db.set("settings", "backupDownload", { at: Date.now(), by: uid, count: out.length });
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
        // Only a photo or PDF. The list of an import has phone numbers, so it is for the owner.
        if (!out || (actor.role !== "owner" && !out.base64) || (actor.role === "driver" && out.uid !== uid)) deny();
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
      // Everything is saved in one step. A row that stays the same is not sent to the phones again.
      if (changed.size)
        await tx`insert into visagam.records as saved (shop,category,id,body) select ${shop}, x.t, x.id, x.body from jsonb_to_recordset(${tx.json([...changed.values()])}::jsonb) as x(t text, id text, body jsonb) on conflict (shop,category,id) do update set body=excluded.body where saved.body is distinct from excluded.body`;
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

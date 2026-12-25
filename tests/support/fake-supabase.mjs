// A stand-in for Supabase on this computer. It runs the real shop function
// (supabase/functions/shop/index.ts) with in-memory sign-in and storage, so
// tests never reach the live project.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { businessDay } from "../../functions/ledger.js";

const at = (path) => new URL("../../" + path, import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("npm:postgres@"))
      return {
        url: "data:text/javascript,export default () => globalThis.fakeShopSql",
        shortCircuit: true,
      };
    // Use the current rules, not the copy left by the last prepare:edge.
    if (specifier.endsWith("_shared/ledger.js"))
      return { url: at("functions/ledger.js"), shortCircuit: true };
    return next(specifier, context);
  },
});

const json = (value) => JSON.parse(JSON.stringify(value));
let records = new Map(),
  // The database counts every change, as 003_small_syncs.sql does.
  rev = 0,
  epoch = randomUUID(),
  turn = Promise.resolve();
const id = (...parts) => JSON.stringify(parts);
function transaction() {
  const draft = new Map(records);
  const tx = async (strings, ...v) => {
    const text = strings.join("?").replace(/\s+/g, " ").trim();
    const rows = [...draft.values()].filter((r) => r.shop === v[0]);
    if (text.startsWith("select pg_advisory_xact_lock")) return [];
    if (text.endsWith("where shop=? and category=? and id=?"))
      return json(rows.filter((r) => r.category === v[1] && r.id === v[2]));
    if (text.endsWith("where shop=? and category=? and body->>?=?"))
      return json(
        rows.filter(
          (r) =>
            r.category === v[1] &&
            r.body[v[2]] != null &&
            String(r.body[v[2]]) === v[3],
        ),
      );
    if (text.endsWith("where shop=? and category=?"))
      return json(rows.filter((r) => r.category === v[1]));
    if (text.endsWith("where shop=? order by category, id")) return json(rows);
    if (text.startsWith("select (select id from visagam.epoch)"))
      return [{ epoch, rev: String(Math.max(0, ...rows.map((r) => r.rev))) }];
    if (text.endsWith("where shop=? and rev > ?::bigint order by rev"))
      return json(rows.filter((r) => r.rev > Number(v[1])).sort((a, b) => a.rev - b.rev).map((r) => ({ t: r.category, body: r.body })));
    if (text.startsWith("insert into visagam.records as saved")) {
      const [shop, changed] = v;
      for (const { t, id: key, body } of changed) {
        const place = id(shop, t, key);
        if (JSON.stringify(draft.get(place)?.body) !== JSON.stringify(body))
          draft.set(place, { shop, category: t, id: key, body, rev: ++rev });
      }
      return [];
    }
    throw Error("The fake database does not know this query: " + text);
  };
  tx.json = json;
  return { tx, commit: () => (records = draft) };
}
globalThis.fakeShopSql = {
  begin(work) {
    const run = turn.then(async () => {
      const { tx, commit } = transaction();
      const result = await work(tx);
      commit();
      return result;
    });
    turn = run.catch(() => {});
    return run;
  },
};
const settings = { SUPABASE_ANON_KEY: "local", SUPABASE_DB_URL: "local" };
let shopFunction;
globalThis.Deno = {
  env: { get: (name) => settings[name] },
  serve: (handler) => (shopFunction = handler),
};
await import(at("supabase/functions/shop/index.ts"));

export async function fakeSupabase({ port = 0 } = {}) {
  records = new Map();
  const users = new Map(),
    access = new Map(),
    renewals = new Map(),
    seen = [];
  const headers = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "*",
    "content-type": "application/json",
  };
  function session(user, renewal) {
    const seconds = 3600;
    const expires_at = Math.floor(Date.now() / 1000) + seconds;
    const part = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const access_token = [
      part({ alg: "HS256", typ: "JWT" }),
      part({ sub: user.id, exp: expires_at, jti: randomUUID() }),
      "signature",
    ].join(".");
    const refresh_token = renewal || randomUUID();
    access.set(access_token, { user, expires_at });
    if (!renewal) renewals.set(refresh_token, { user });
    return {
      access_token,
      refresh_token,
      token_type: "bearer",
      expires_in: seconds,
      expires_at,
      user: { id: user.id, email: user.email, aud: "authenticated" },
    };
  }
  const state = { authStatus: 0 };
  async function route(req, url, body) {
    if (url.pathname === "/auth/v1/user") {
      if (state.authStatus) return [state.authStatus, {}];
      const token = (req.headers.authorization || "").replace("Bearer ", "");
      const found = access.get(token);
      if (!token) return [401, { error_code: "no_authorization" }];
      if (!found || found.expires_at * 1000 <= Date.now())
        return [403, { error_code: "bad_jwt" }];
      return [200, { id: found.user.id }];
    }
    if (url.pathname === "/auth/v1/logout") return [204, null];
    if (url.pathname === "/auth/v1/token") {
      const p = JSON.parse(body);
      if (url.searchParams.get("grant_type") === "refresh_token") {
        const used = renewals.get(p.refresh_token);
        // As in Supabase, a used token works again only while the one that replaced it
        // is unused. That covers a reply lost with the signal.
        if (!used || renewals.get(used.next)?.next)
          return [400, { error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" }];
        const next = session(used.user, used.next);
        used.next = next.refresh_token;
        return [200, next];
      }
      const user = users.get(p.email);
      return user?.password === p.password
        ? [200, session(user)]
        : [400, { error_code: "invalid_credentials", msg: "Invalid login credentials" }];
    }
    return [404, {}];
  }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "OPTIONS") return res.writeHead(204, headers).end();
    let body = "";
    for await (const chunk of req) body += chunk;
    if (url.pathname === "/functions/v1/shop") {
      const answer = await shopFunction(
        new Request("http://localhost/", {
          method: "POST",
          headers: { Authorization: req.headers.authorization || "" },
          body,
        }),
      );
      const { method, payload } = JSON.parse(body);
      const text = await answer.text();
      seen.push({ method, status: answer.status, event: payload.event, device: payload.device, bytes: body.length + text.length });
      res.writeHead(answer.status, headers).end(text);
      return;
    }
    const [status, value] = await route(req, url, body);
    res.writeHead(status, headers).end(value === null ? undefined : JSON.stringify(value));
  });
  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  const url = "http://127.0.0.1:" + server.address().port;
  settings.SUPABASE_URL = url;

  const shop = {
    url,
    seen,
    state,
    // Records as the server holds them: shop.table("receipts")
    table: (category) =>
      Object.fromEntries(
        [...records.values()]
          .filter((r) => r.category === category)
          .map((r) => [r.id, r.body]),
      ),
    put: (category, key, body) =>
      records.set(id("visagam", category, key), {
        shop: "visagam",
        category,
        id: key,
        body: { ...body, id: key },
        rev: ++rev,
      }),
    // The backup was put back into another database.
    restored: () => (epoch = randomUUID()),
    addUser(email, member, device) {
      const user = { id: randomUUID(), email, password: "practice-only" };
      users.set(email, user);
      if (member) shop.put("members", user.id, { active: true, ...member });
      const phone = { uid: user.id, email, device: device || randomUUID() };
      if (device !== null)
        shop.put("devices", phone.device, { uid: user.id, active: true, expected: true });
      return phone;
    },
    approve: (uid, device) =>
      shop.put("devices", device, { uid, active: true, expected: true }),
    // One hour passes: this person's access tokens stop working, renewals still work.
    expireTokens: (uid) =>
      access.forEach((t) => t.user.id === uid && (t.expires_at = 0)),
    // The account is blocked: renewals are refused too.
    refuseRenewals: (uid) =>
      renewals.forEach((r, token) => r.user.id === uid && renewals.delete(token)),
    async call(who, method, payload = {}, { signedIn = true } = {}) {
      const token = signedIn ? session({ id: who.uid }).access_token : "";
      const asked = JSON.stringify({ method, payload: { shop: "visagam", device: who.device, ...payload } });
      const answer = await fetch(url + "/functions/v1/shop", {
          method: "POST",
          headers: token ? { Authorization: "Bearer " + token } : {},
          body: asked,
        }),
        text = await answer.text();
      // Both ways, without the compression that the internet adds.
      return { status: answer.status, body: JSON.parse(text), bytes: Buffer.byteLength(asked) + Buffer.byteLength(text) };
    },
    async post(who, type, p = {}, extra = {}) {
      const event = {
        id: randomUUID(),
        type,
        p,
        day: businessDay(),
        shop: "visagam",
        uid: who.uid,
        device: who.device,
        offline: false,
        ...extra,
      };
      const answer = await shop.call(who, "submitEvent", { event });
      return { ...answer, id: event.id };
    },
    async view(who) {
      const { status, body } = await shop.call(who, "workspace");
      if (status !== 200) throw Error(body.error);
      return body.data;
    },
    close: () => new Promise((ok) => server.close(ok)),
  };
  return shop;
}

// One copy of the real server function in its own process, as Supabase runs several of them.
// Started by tests/support/postgres.mjs. It talks to a database on this computer only.
import { createServer } from "node:http";
import { registerHooks } from "node:module";
const at = (path) => new URL("../../" + path, import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("npm:postgres@")) return next("postgres", context);
    if (specifier.endsWith("_shared/ledger.js")) return { url: at("functions/ledger.js"), shortCircuit: true };
    return next(specifier, context);
  },
});
let handler;
globalThis.Deno = {
  env: { get: (name) => process.env[name] },
  serve: (fn) => (handler = fn),
};
await import(at("supabase/functions/shop/index.ts"));
const server = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const answer = await handler(
    new Request("http://localhost/", { method: "POST", headers: { Authorization: req.headers.authorization || "" }, body }),
  );
  res.writeHead(answer.status, { "content-type": "application/json" }).end(await answer.text());
});
// The checks can be busy for some seconds. An idle connection must stay open for them.
server.keepAliveTimeout = 120000;
server.listen(0, "127.0.0.1", () => process.send(server.address().port));
process.on("disconnect", () => process.exit());

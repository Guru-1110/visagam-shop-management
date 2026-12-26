// Shared by the browser checks: a small web server for a built app, and the runner.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
export async function serve(root) {
  const site = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    if (pathname === "/index.html") {
      res.writeHead(308, { Location: "/" }).end();
      return;
    }
    try {
      const path = resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
      if (!path.startsWith(root)) throw Error();
      const file = await readFile(path);
      res.setHeader("content-type", types[extname(path)] || "application/octet-stream");
      res.end(file);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok) => site.listen(0, "127.0.0.1", ok));
  return {
    address: "http://127.0.0.1:" + site.address().port,
    close: () => new Promise((ok) => site.close(ok)),
  };
}
// Runs the checks at the same time, each with its own phones, and prints every result.
export async function runAll(checks, close) {
  let failed = 0;
  const only = process.argv[2];
  try {
    await Promise.all(
      Object.entries(checks)
        .filter(([name]) => !only || name.includes(only))
        .map(async ([name, run]) => {
          try {
            await run();
            console.log("PASS  " + name);
          } catch (e) {
            failed++;
            console.log("FAIL  " + name + "\n      " + (e.message + (e.cause ? " · " + (e.cause.code || e.cause.message) : "")).split("\n").slice(0, 6).join("\n      "));
          }
        }),
    );
  } finally {
    await close();
  }
  if (failed) process.exitCode = 1;
}

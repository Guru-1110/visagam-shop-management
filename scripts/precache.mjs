import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
export async function cacheBuild(directory) {
const names = (await readdir(directory, { recursive: true, withFileTypes: true }))
  .filter((e) => e.isFile() && e.name !== "sw.js")
  .map((e) => "/" + relative(directory, resolve(e.parentPath,e.name)).split("\\").join("/"));
const digest = createHash("sha256");
for (const n of names) digest.update(await readFile(directory + n));
// Cloudflare redirects /index.html to /. A redirected response cannot serve a navigation.
// Use a separate cache even when the files match an older, still-active worker.
const files = names.map((name) => name === "/index.html" ? "/" : name);
const cache = "visagam-shell-root-" + digest.digest("hex").slice(0, 16);
await writeFile(
  resolve(directory,"sw.js"),
  `const CACHE=${JSON.stringify(cache)},FILES=${JSON.stringify(files)};
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('visagam-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
if(e.request.mode==='navigate')e.respondWith(caches.open(CACHE).then(async c=>await c.match('/')||fetch(e.request)));
else if(FILES.includes(new URL(e.request.url).pathname))e.respondWith(caches.open(CACHE).then(async c=>await c.match(e.request)||fetch(e.request)));});`,
);

}
if(import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await cacheBuild("dist");

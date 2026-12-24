// Builds the public demo. It must never contain the shop's private settings, so it ignores
// every .env file and any VITE_ setting already on this computer.
import { build } from "vite";
import { cacheBuild } from "./precache.mjs";
for (const name of Object.keys(process.env))
  if (/^VITE_/i.test(name)) delete process.env[name];
await build({ mode: "demo", envFile: false, build: { outDir: "dist-demo" } });
await cacheBuild("dist-demo");

import { build, loadEnv } from "vite";
import { resolve } from "node:path";

// Firebase provides GCLOUD_PROJECT to Hosting predeploy hooks.
const config = loadEnv("production", process.cwd(), "VITE_");
const required = [
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_APP_ID",
  "VITE_FIREBASE_API_KEY",
];
const missing = required.filter((key) => !config[key]?.trim());
if (missing.length) {
  throw Error("Shared shop configuration is missing: " + missing.join(", ") +
    ". Enter the shop web app configuration in .env.production.local.");
}
if (config.VITE_USE_EMULATORS === "true" ||
    config.VITE_FIREBASE_PROJECT_ID.startsWith("demo-")) {
  throw Error("Live Hosting requires the shop's production Firebase project.");
}
if (process.env.GCLOUD_PROJECT &&
    config.VITE_FIREBASE_PROJECT_ID !== process.env.GCLOUD_PROJECT) {
  throw Error("The Hosting project differs from the project's web configuration.");
}
await build({mode:"production", build:{outDir:resolve("dist-live")}});
await import("./precache.mjs").then(({cacheBuild})=>cacheBuild("dist-live"));

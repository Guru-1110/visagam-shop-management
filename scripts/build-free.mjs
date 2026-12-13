import { build, loadEnv } from "vite";
import { cacheBuild } from "./precache.mjs";
const env = loadEnv("production", process.cwd(), "VITE_");
if (
  !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.VITE_SUPABASE_URL || "") ||
  !env.VITE_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_")
) {
  throw Error(
    "Enter the Supabase project URL and its public sb_publishable_ key in .env.production.local.",
  );
}
if (env.VITE_FIREBASE_PROJECT_ID)
  throw Error("Remove the Firebase project setting from the free deployment.");
await build({ build: { outDir: "dist-free" } });
await cacheBuild("dist-free");

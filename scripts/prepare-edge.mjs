import { copyFile, mkdir } from "node:fs/promises";
await mkdir("supabase/functions/_shared", { recursive: true });
await copyFile("functions/ledger.js", "supabase/functions/_shared/ledger.js");

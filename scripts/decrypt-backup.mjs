// Writes the records of an encrypted backup to a new file that anyone can read. Delete it after use.
import { writeFile } from "node:fs/promises";
import { openBackup } from "./backup-file.mjs";

const [backupPath, passwordPath, outputPath] = process.argv.slice(2);
if (!outputPath) throw Error("Usage: node scripts/decrypt-backup.mjs BACKUP PASSWORD.txt NEW_OUTPUT.json");
const records = await openBackup(backupPath, passwordPath);
await writeFile(outputPath, JSON.stringify(records), { flag: "wx", mode: 0o600 });

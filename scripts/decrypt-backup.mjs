import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const [backupPath, keyPath, outputPath] = process.argv.slice(2);
if (!outputPath) throw Error("Usage: node scripts/decrypt-backup.mjs BACKUP KEY NEW_OUTPUT.json");
const backup = JSON.parse(await readFile(backupPath, "utf8"));
if (![1, 2].includes(backup.version) || backup.algorithm !== "AES-256-GCM")
  throw Error("Unsupported backup format");
const secret = (await readFile(keyPath, "utf8")).replace(/\r?\n$/, "");
const key = backup.version === 1
  ? Buffer.from(secret.trim(), "base64")
  : pbkdf2Sync(secret, Buffer.from(backup.salt, "base64"), 600000, 32, "sha256");
const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(backup.nonce, "base64"));
decipher.setAuthTag(Buffer.from(backup.tag, "base64"));
const records = Buffer.concat([decipher.update(Buffer.from(backup.ciphertext, "base64")), decipher.final()]);
if (!Array.isArray(JSON.parse(records))) throw Error("Invalid ledger backup");
await writeFile(outputPath, records, { flag: "wx", mode: 0o600 });

// Opens an encrypted backup file with the password that is saved in a text file.
import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import { readFile } from "node:fs/promises";

export async function openBackup(backupPath, passwordPath) {
  let backup;
  try {
    backup = JSON.parse(await readFile(backupPath, "utf8"));
  } catch (e) {
    throw Error(e.code === "ENOENT" ? "The backup file was not found" : "This is not a backup file, or it is damaged");
  }
  if (![1, 2].includes(backup.version) || backup.algorithm !== "AES-256-GCM")
    throw Error("Unsupported backup format");
  const secret = (await readFile(passwordPath, "utf8")).replace(/^\ufeff/, "").replace(/\r?\n$/, "");
  const key =
    backup.version === 1
      ? Buffer.from(secret.trim(), "base64")
      : pbkdf2Sync(secret, Buffer.from(backup.salt, "base64"), 600000, 32, "sha256");
  let text;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(backup.nonce, "base64"));
    decipher.setAuthTag(Buffer.from(backup.tag, "base64"));
    text = Buffer.concat([decipher.update(Buffer.from(backup.ciphertext, "base64")), decipher.final()]);
  } catch {
    throw Error("The password is wrong, or the backup file is damaged");
  }
  const records = JSON.parse(text);
  if (!Array.isArray(records) || !records.length || records.some((r) => !r.shop || !r.category || !r.id || !r.body))
    throw Error("Invalid ledger backup");
  return records;
}

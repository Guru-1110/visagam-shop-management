function base64(bytes) {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 24576) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
  }
  return chunks.join("");
}

export async function encryptLedger(records, password) {
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const secret = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    secret, { name: "AES-GCM", length: 256 }, false, ["encrypt"],
  );
  const payload = encoder.encode(JSON.stringify(records));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, payload));
  return {
    version: 2, algorithm: "AES-256-GCM", salt: base64(salt), nonce: base64(nonce),
    ciphertext: base64(sealed.subarray(0, -16)), tag: base64(sealed.subarray(-16)),
  };
}

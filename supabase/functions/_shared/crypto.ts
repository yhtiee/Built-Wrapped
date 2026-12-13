// AES-256-GCM for GitHub tokens at rest. WebCrypto only, so it runs in Deno and Node.
// The key is a 32-byte value given as 64 hex characters (GW_TOKEN_ENCRYPTION_KEY, a Supabase secret).

export interface Sealed {
  /** base64 ciphertext (includes the GCM tag). */
  ciphertext: string;
  /** base64 12-byte IV. */
  iv: string;
}

export async function importKey(hex: string): Promise<CryptoKey> {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("Encryption key must be 64 hex characters (32 bytes).");
  const raw = new Uint8Array(hex.match(/../g)!.map((b) => parseInt(b, 16)));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function seal(key: CryptoKey, plaintext: string, aad?: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, ...(aad ? { additionalData: new TextEncoder().encode(aad) } : {}) },
    key,
    new TextEncoder().encode(plaintext),
  );
  return { ciphertext: toB64(new Uint8Array(data)), iv: toB64(iv) };
}

/** `aad` binds the ciphertext to its owner (the user id), so a row copied to another user won't decrypt. */
export async function open(key: CryptoKey, sealed: Sealed, aad?: string): Promise<string> {
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromB64(sealed.iv), ...(aad ? { additionalData: new TextEncoder().encode(aad) } : {}) },
    key,
    fromB64(sealed.ciphertext),
  );
  return new TextDecoder().decode(data);
}

function toB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

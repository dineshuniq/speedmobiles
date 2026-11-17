/** Encryption core shared by the app (via secrets.ts, server-only) and seed scripts. */
import { createCipheriv, createDecipheriv, randomBytes, randomInt } from "node:crypto";

/**
 * Application-layer encryption for device passwords / security patterns.
 * AES-256-GCM; output "v1.<iv>.<tag>.<ciphertext>" (base64url). A DB dump alone
 * does not reveal customer passcodes.
 */
function key(override?: string): Buffer {
  const k = Buffer.from(override ?? process.env.DEVICE_SECRET_KEY ?? "", "base64url");
  if (k.length !== 32) throw new Error("DEVICE_SECRET_KEY must be 32 bytes, base64url-encoded");
  return k;
}

/** keyB64 overrides DEVICE_SECRET_KEY (used only by the key-rotation script). */
export function encryptSecret(plain: string | null | undefined, keyB64?: string): string | null {
  if (!plain) return null;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(keyB64), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv, c.getAuthTag(), ct].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptSecret(enc: string | null | undefined, keyB64?: string): string | null {
  if (!enc) return null;
  const [v, iv, tag, ct] = enc.split(".");
  if (v !== "v1") throw new Error("Unknown secret format");
  const d = createDecipheriv("aes-256-gcm", key(keyB64), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32

/** Random key embedded in the printed QR link (≈1.1 × 10¹² combinations). */
export function generateStatusKey(len = 8): string {
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Secrets at rest.
 *
 * - encryptSecret/decryptSecret: AES-256-GCM with the master key (APP_ENCRYPTION_KEY),
 *   optional AAD. Format: v1.<iv>.<tag>.<ciphertext> (base64url).
 * - sealSecret/openSecret: envelope encryption for API keys. Each secret gets its own random
 *   data key (DEK); the DEK is wrapped with the master key (KEK). Both layers are bound to a
 *   context string (AAD), so a sealed value can't be moved to another provider/row.
 *   Format: e1.<wrapped DEK>~<ciphertext>. The master key never touches the database.
 */
const VERSION = "v1";
const ENVELOPE = "e1";

function key(base64Key: string): Buffer {
  const k = Buffer.from(base64Key, "base64");
  if (k.length !== 32) throw new Error("APP_ENCRYPTION_KEY must be 32 bytes");
  return k;
}

function gcmEncrypt(plaintext: Buffer, k: Buffer, aad?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  if (aad) cipher.setAAD(Buffer.from(aad, "utf8"));
  const data = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return [
    VERSION,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    data.toString("base64url"),
  ].join(".");
}

function gcmDecrypt(payload: string, k: Buffer, aad?: string): Buffer {
  const [version, iv, tag, data] = payload.split(".");
  if (version !== VERSION || !iv || !tag || !data) throw new Error("Unsupported secret format");
  const decipher = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64url"));
  if (aad) decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]);
}

export function encryptSecret(plaintext: string, base64Key: string, aad?: string): string {
  return gcmEncrypt(Buffer.from(plaintext, "utf8"), key(base64Key), aad);
}

export function decryptSecret(payload: string, base64Key: string, aad?: string): string {
  return gcmDecrypt(payload, key(base64Key), aad).toString("utf8");
}

export function sealSecret(plaintext: string, masterKey: string, context: string): string {
  const dek = randomBytes(32);
  try {
    const wrapped = gcmEncrypt(dek, key(masterKey), `dek|${context}`);
    const sealed = gcmEncrypt(Buffer.from(plaintext, "utf8"), dek, `secret|${context}`);
    return `${ENVELOPE}.${wrapped}~${sealed}`;
  } finally {
    dek.fill(0);
  }
}

export function openSecret(payload: string, masterKey: string, context: string): string {
  if (!payload.startsWith(`${ENVELOPE}.`)) throw new Error("Unsupported envelope format");
  const [wrapped, sealed] = payload.slice(ENVELOPE.length + 1).split("~");
  if (!wrapped || !sealed) throw new Error("Malformed envelope");
  const dek = gcmDecrypt(wrapped, key(masterKey), `dek|${context}`);
  try {
    return gcmDecrypt(sealed, dek, `secret|${context}`).toString("utf8");
  } finally {
    dek.fill(0);
  }
}

/** Non-reversible fingerprint to recognise a key in the UI/audit log without revealing it. */
export const secretFingerprint = (secret: string) =>
  createHash("sha256").update(secret).digest("hex").slice(0, 12);

/** "sk-ant-api03-…AbCd" → "…AbCd" */
export const secretHint = (secret: string) => `…${secret.slice(-4)}`;

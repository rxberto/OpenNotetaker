import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  type DecipherGCM,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { Transform, type TransformCallback } from "node:stream";

/**
 * Encrypted database backups (streaming AES-256-GCM).
 *
 * Key: HKDF-SHA256 over the master key (APP_ENCRYPTION_KEY, or BACKUP_ENCRYPTION_KEY when set)
 * with a random per-file salt and the label below. Why derived and not a separate secret by
 * default: a backup is useless without APP_ENCRYPTION_KEY anyway (every API key and OAuth token
 * inside is sealed with it), so one secret to keep safe is one fewer to lose; HKDF gives
 * domain separation, so the backup key is never the key that seals secrets, and every file gets
 * its own key. BACKUP_ENCRYPTION_KEY exists for people who rotate the master key often or want
 * to hand backups to someone who must not hold the app key.
 *
 * File layout: "ONTBK1" | keyId (8) | salt (16) | iv (12) | ciphertext… | tag (16)
 * keyId is an HMAC fingerprint of the master key: restoring with the wrong key fails fast with a
 * clear message instead of "unsupported state".
 */
const MAGIC = Buffer.from("ONTBK1", "ascii");
const INFO = "opennotetaker:backup:v1";
export const BACKUP_HEADER_BYTES = MAGIC.length + 8 + 16 + 12;
const TAG_BYTES = 16;

function masterBytes(base64Key: string): Buffer {
  const k = Buffer.from(base64Key, "base64");
  if (k.length !== 32) throw new Error("Backup key must be 32 bytes (base64)");
  return k;
}

export function backupKeyId(base64Key: string): Buffer {
  return createHmac("sha256", masterBytes(base64Key))
    .update("backup-key-id")
    .digest()
    .subarray(0, 8);
}

function deriveKey(base64Key: string, salt: Buffer): Buffer {
  return Buffer.from(hkdfSync("sha256", masterBytes(base64Key), salt, INFO, 32));
}

export class BackupKeyError extends Error {}

/** Encrypts a stream (pg_dump output). The auth tag is appended when the input ends. */
export function encryptBackupStream(base64Key: string): Transform {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(base64Key, salt), iv);
  cipher.setAAD(MAGIC);
  let started = false;
  return new Transform({
    transform(chunk: Buffer, _enc, cb: TransformCallback) {
      if (!started) {
        started = true;
        this.push(Buffer.concat([MAGIC, backupKeyId(base64Key), salt, iv]));
      }
      cb(null, cipher.update(chunk));
    },
    flush(cb: TransformCallback) {
      if (!started) this.push(Buffer.concat([MAGIC, backupKeyId(base64Key), salt, iv]));
      this.push(cipher.final());
      cb(null, cipher.getAuthTag());
    },
  });
}

/**
 * Decrypts a backup stream. Plaintext is emitted as it streams, but the stream only ends
 * successfully if the auth tag verifies: write to a temporary file and use it only after
 * `finish` (the restore CLI does exactly that).
 */
export function decryptBackupStream(base64Key: string): Transform {
  let header = Buffer.alloc(0);
  let decipher: DecipherGCM | null = null;
  let tail = Buffer.alloc(0); // last 16 bytes are the tag: always hold them back
  return new Transform({
    transform(chunk: Buffer, _enc, cb: TransformCallback) {
      try {
        let data = chunk;
        if (!decipher) {
          header = Buffer.concat([header, data]);
          if (header.length < BACKUP_HEADER_BYTES) return cb();
          if (!header.subarray(0, MAGIC.length).equals(MAGIC)) {
            throw new BackupKeyError("Not an OpenNotetaker backup (bad header)");
          }
          const o = MAGIC.length;
          const keyId = header.subarray(o, o + 8);
          if (!keyId.equals(backupKeyId(base64Key))) {
            throw new BackupKeyError(
              "This backup was encrypted with a different key (APP_ENCRYPTION_KEY / BACKUP_ENCRYPTION_KEY)",
            );
          }
          const salt = header.subarray(o + 8, o + 24);
          const iv = header.subarray(o + 24, o + 36);
          decipher = createDecipheriv("aes-256-gcm", deriveKey(base64Key, salt), iv);
          decipher.setAAD(MAGIC);
          data = header.subarray(BACKUP_HEADER_BYTES);
        }
        const all = Buffer.concat([tail, data]);
        const cut = Math.max(0, all.length - TAG_BYTES);
        tail = all.subarray(cut);
        cb(null, decipher.update(all.subarray(0, cut)));
      } catch (err) {
        cb(err as Error);
      }
    },
    flush(cb: TransformCallback) {
      try {
        if (!decipher || tail.length !== TAG_BYTES) throw new BackupKeyError("Truncated backup");
        decipher.setAuthTag(tail);
        cb(null, decipher.final());
      } catch (err) {
        cb(
          err instanceof BackupKeyError
            ? err
            : new BackupKeyError("Backup integrity check failed (corrupted or tampered)"),
        );
      }
    },
  });
}

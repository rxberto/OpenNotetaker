import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { describe, expect, it } from "vitest";
import { BACKUP_HEADER_BYTES, decryptBackupStream, encryptBackupStream } from "./backup-crypto";

const key = randomBytes(32).toString("base64");
const encrypt = (parts: Buffer[], k = key) =>
  buffer(Readable.from(parts).pipe(encryptBackupStream(k)));
const decrypt = (data: Buffer, k = key, chunk = 7_777) => {
  const parts: Buffer[] = [];
  for (let i = 0; i < data.length; i += chunk) parts.push(data.subarray(i, i + chunk));
  return buffer(Readable.from(parts).pipe(decryptBackupStream(k)));
};

describe("backup encryption", () => {
  it("round-trips a multi-chunk dump and hides the plaintext", async () => {
    const plain = Buffer.concat([Buffer.from("PGDMP"), randomBytes(200_000)]);
    const enc = await encrypt([plain.subarray(0, 50_000), plain.subarray(50_000)]);
    expect(enc.subarray(0, 6).toString()).toBe("ONTBK1");
    expect(enc.includes(Buffer.from("PGDMP"))).toBe(false);
    expect(enc.length).toBe(plain.length + BACKUP_HEADER_BYTES + 16);
    expect((await decrypt(enc)).equals(plain)).toBe(true);
    expect((await decrypt(enc, key, 1)).equals(plain)).toBe(true);
  });

  it("uses a fresh salt per file", async () => {
    const a = await encrypt([Buffer.from("same")]);
    const b = await encrypt([Buffer.from("same")]);
    expect(a.equals(b)).toBe(false);
  });

  it("handles an empty dump", async () => {
    expect((await decrypt(await encrypt([]))).length).toBe(0);
  });

  it("rejects the wrong key, tampering and truncation", async () => {
    const enc = await encrypt([Buffer.from("secret data")]);
    await expect(decrypt(enc, randomBytes(32).toString("base64"))).rejects.toThrow(/different key/);
    const tampered = Buffer.from(enc);
    tampered[BACKUP_HEADER_BYTES] = (tampered[BACKUP_HEADER_BYTES] ?? 0) ^ 1;
    await expect(decrypt(tampered)).rejects.toThrow(/integrity/);
    await expect(decrypt(enc.subarray(0, enc.length - 3))).rejects.toThrow(/integrity|Truncated/);
    await expect(
      decrypt(Buffer.from("PGDMP not encrypted at all, just a plain custom-format dump")),
    ).rejects.toThrow(/header/);
  });
});

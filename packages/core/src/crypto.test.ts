import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./crypto";

const k = randomBytes(32).toString("base64");

describe("encryptSecret / decryptSecret", () => {
  it("round-trips and never repeats ciphertext", () => {
    const a = encryptSecret("refresh-token-ñ", k);
    const b = encryptSecret("refresh-token-ñ", k);
    expect(a).not.toBe(b);
    expect(a).not.toContain("refresh");
    expect(decryptSecret(a, k)).toBe("refresh-token-ñ");
  });

  it("rejects tampering and the wrong key", () => {
    const c = encryptSecret("secret", k);
    const parts = c.split(".");
    parts[3] = `${parts[3]?.slice(0, -2)}AA`;
    expect(() => decryptSecret(parts.join("."), k)).toThrow();
    expect(() => decryptSecret(c, randomBytes(32).toString("base64"))).toThrow();
  });
});

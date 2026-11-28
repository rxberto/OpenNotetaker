import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  openSecret,
  sealSecret,
  secretFingerprint,
  secretHint,
} from "./crypto";

const k = randomBytes(32).toString("base64");
const other = randomBytes(32).toString("base64");

describe("encryptSecret / decryptSecret", () => {
  it("round-trips and never repeats ciphertext", () => {
    const a = encryptSecret("refresh-token-ñ", k);
    const b = encryptSecret("refresh-token-ñ", k);
    expect(a).not.toBe(b);
    expect(a).not.toContain("refresh");
    expect(decryptSecret(a, k)).toBe("refresh-token-ñ");
  });

  it("rejects tampering, the wrong key and the wrong AAD", () => {
    const c = encryptSecret("secret", k, "ctx");
    const parts = c.split(".");
    parts[3] = `${parts[3]?.slice(0, -2)}AA`;
    expect(() => decryptSecret(parts.join("."), k, "ctx")).toThrow();
    expect(() => decryptSecret(c, other, "ctx")).toThrow();
    expect(() => decryptSecret(c, k, "other")).toThrow();
  });
});

describe("sealSecret / openSecret (envelope)", () => {
  const apiKey = "sk-ant-api03-EXAMPLE-not-a-real-key-1234";

  it("round-trips with a fresh data key every time", () => {
    const a = sealSecret(apiKey, k, "provider:anthropic");
    const b = sealSecret(apiKey, k, "provider:anthropic");
    expect(a).not.toBe(b);
    expect(a.startsWith("e1.")).toBe(true);
    expect(a).not.toContain("sk-ant");
    expect(openSecret(a, k, "provider:anthropic")).toBe(apiKey);
  });

  it("is bound to its context: a sealed key can't be moved to another provider", () => {
    const sealed = sealSecret(apiKey, k, "provider:anthropic");
    expect(() => openSecret(sealed, k, "provider:mistral")).toThrow();
  });

  it("can't be opened without the master key", () => {
    const sealed = sealSecret(apiKey, k, "provider:anthropic");
    expect(() => openSecret(sealed, other, "provider:anthropic")).toThrow();
  });

  it("builds non-reversible hints", () => {
    expect(secretHint(apiKey)).toBe("…1234");
    expect(secretFingerprint(apiKey)).toHaveLength(12);
    expect(secretFingerprint(apiKey)).not.toContain("sk");
  });
});

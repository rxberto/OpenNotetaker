import { describe, expect, it } from "vitest";
import { bearerToken, generateIngestToken, hashToken, RateLimiter } from "./tokens";

describe("ingest tokens", () => {
  it("generates prefixed tokens whose hash is stable", () => {
    const { token, hash } = generateIngestToken();
    expect(token.startsWith("ont_")).toBe(true);
    expect(hashToken(token)).toBe(hash);
    expect(hash).toHaveLength(64);
  });

  it("parses only Bearer headers with our prefix", () => {
    expect(bearerToken("Bearer ont_abc")).toBe("ont_abc");
    expect(bearerToken("bearer ont_abc")).toBe("ont_abc");
    expect(bearerToken("Bearer sk-other")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});

describe("RateLimiter", () => {
  it("allows up to the limit per window", () => {
    const rl = new RateLimiter(2, 1000);
    expect([rl.allow("t", 0), rl.allow("t", 10), rl.allow("t", 20)]).toEqual([true, true, false]);
    expect(rl.allow("t", 1000)).toBe(true);
    expect(rl.allow("other", 20)).toBe(true);
  });
});

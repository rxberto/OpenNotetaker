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

describe("RateLimiter memory bound", () => {
  it("never keeps more than maxKeys keys, even with endless random keys", () => {
    const l = new RateLimiter(5, 60_000, 100);
    for (let i = 0; i < 10_000; i++) l.allow(`random-${i}`, 1000);
    expect(l.size).toBeLessThanOrEqual(100);
  });
  it("still limits a key that keeps coming back", () => {
    const l = new RateLimiter(3, 60_000, 100);
    const results = Array.from({ length: 5 }, () => l.allow("same", 1000));
    expect(results).toEqual([true, true, true, false, false]);
    expect(l.allow("same", 62_000)).toBe(true); // next window
  });
});

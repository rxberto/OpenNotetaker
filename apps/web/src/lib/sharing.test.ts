import { describe, expect, it } from "vitest";
import {
  anonymousVisitorId,
  canViewShare,
  clientIp,
  DEFAULT_SHARE_PARTS,
  expiryFromNow,
  hashShareToken,
  isShareTokenShape,
  normalizeParts,
  shareDecision,
  shareEmail,
  shareToken,
  summarizeViews,
} from "./sharing";

const key = Buffer.alloc(32, 7).toString("base64");
const otherKey = Buffer.alloc(32, 9).toString("base64");

describe("share links", () => {
  it("derives a stable, URL-safe token that depends on the nonce and the key", () => {
    const t = shareToken("nonce-a", key);
    expect(isShareTokenShape(t)).toBe(true);
    expect(shareToken("nonce-a", key)).toBe(t);
    expect(shareToken("nonce-b", key)).not.toBe(t);
    expect(shareToken("nonce-a", otherKey)).not.toBe(t);
    expect(hashShareToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashShareToken(t)).not.toContain(t);
  });

  it("rejects malformed tokens before any lookup", () => {
    expect(isShareTokenShape("short")).toBe(false);
    expect(isShareTokenShape(`${"a".repeat(42)}/`)).toBe(false);
  });
});

describe("who can open a share", () => {
  const share = { userId: "owner", access: "restricted" as const };
  it("restricted: the owner and the people added, nobody else", () => {
    expect(canViewShare(share, [], { userId: "owner", email: null })).toBe(true);
    expect(canViewShare(share, ["ana@x.com"], { userId: null, email: "Ana@X.com" })).toBe(true);
    expect(canViewShare(share, ["ana@x.com"], { userId: null, email: "eve@x.com" })).toBe(false);
    expect(canViewShare(share, ["ana@x.com"], { userId: null, email: null })).toBe(false);
    expect(canViewShare(share, [], { userId: "someone-else", email: null })).toBe(false);
  });
  it("anyone with the link: no sign-in needed", () => {
    expect(canViewShare({ ...share, access: "anyone" }, [], { userId: null, email: null })).toBe(
      true,
    );
  });
});

describe("share settings", () => {
  it("normalizes stored parts and keeps audio off by default", () => {
    expect(normalizeParts(null)).toEqual(DEFAULT_SHARE_PARTS);
    expect(normalizeParts({ audio: true, evil: true, summary: "yes" })).toEqual({
      ...DEFAULT_SHARE_PARTS,
      audio: true,
    });
    expect(DEFAULT_SHARE_PARTS.audio).toBe(false);
  });
  it("validates and lower-cases emails", () => {
    expect(shareEmail.parse("Ana@Example.COM")).toBe("ana@example.com");
    expect(shareEmail.safeParse("not-an-email").success).toBe(false);
  });
});

describe("views log", () => {
  it("groups by person (email) or anonymous visitor, most recent first", () => {
    const at = (m: number) => new Date(Date.UTC(2026, 10, 30, 10, m));
    const s = summarizeViews([
      { email: "ana@x.com", visitorId: "v1", createdAt: at(0) },
      { email: null, visitorId: "v2", createdAt: at(5) },
      { email: "ana@x.com", visitorId: "v3", createdAt: at(40) },
      { email: null, visitorId: "v4", createdAt: at(20) },
    ]);
    expect(s.total).toBe(4);
    expect(s.viewers.map((v) => [v.email, v.anonymous, v.count])).toEqual([
      ["ana@x.com", null, 2],
      [null, 2, 1],
      [null, 1, 1],
    ]);
  });
});

describe("anonymous visitors (no cookie, no stored IP)", () => {
  const base = {
    shareId: "s1",
    ip: "203.0.113.7",
    userAgent: "UA",
    now: new Date("2026-11-30T10:00:00Z"),
  };
  it("is stable within a day for the same person and share", () => {
    expect(anonymousVisitorId(base, key)).toBe(
      anonymousVisitorId({ ...base, now: new Date("2026-11-30T23:00:00Z") }, key),
    );
  });
  it("changes with the day, the share, the person or the key, and never contains the IP", () => {
    const id = anonymousVisitorId(base, key);
    expect(anonymousVisitorId({ ...base, now: new Date("2026-12-01T10:00:00Z") }, key)).not.toBe(
      id,
    );
    expect(anonymousVisitorId({ ...base, shareId: "s2" }, key)).not.toBe(id);
    expect(anonymousVisitorId({ ...base, ip: "203.0.113.8" }, key)).not.toBe(id);
    expect(anonymousVisitorId(base, otherKey)).not.toBe(id);
    expect(id).not.toContain("203");
  });
  it("reads the first hop of the proxy chain", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe(
      "198.51.100.1",
    );
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("expiring links", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  const past = new Date("2026-11-30T11:59:59Z");
  const future = new Date("2026-12-07T12:00:00Z");
  const share = { userId: "owner", access: "anyone" as const };
  it("nobody but the owner gets in once it has expired", () => {
    const anon = { userId: null, email: null };
    expect(shareDecision({ ...share, expiresAt: future }, [], anon, now)).toBe("ok");
    expect(shareDecision({ ...share, expiresAt: past }, [], anon, now)).toBe("expired");
    expect(shareDecision({ ...share, expiresAt: now }, [], anon, now)).toBe("expired");
    expect(
      shareDecision(
        { ...share, access: "restricted", expiresAt: past },
        ["ana@x.com"],
        {
          userId: null,
          email: "ana@x.com",
        },
        now,
      ),
    ).toBe("expired");
    expect(
      shareDecision({ ...share, expiresAt: past }, [], { userId: "owner", email: null }, now),
    ).toBe("ok");
  });
  it("computes expiry from the chosen number of days", () => {
    expect(expiryFromNow(null, now)).toBeNull();
    expect(expiryFromNow(7, now)?.toISOString()).toBe("2026-12-07T12:00:00.000Z");
  });
});

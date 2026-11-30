import { createHash, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { z } from "zod";
import { DEFAULT_SHARE_PARTS, SHARE_PARTS, type ShareParts } from "./share-parts";

export * from "./share-parts";

/** Stored parts → a complete, safe object (unknown keys dropped, missing ones default). */
export function normalizeParts(value: unknown): ShareParts {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(
    SHARE_PARTS.map((p) => [p, typeof raw[p] === "boolean" ? raw[p] : DEFAULT_SHARE_PARTS[p]]),
  ) as ShareParts;
}

export const shareEmail = z
  .email()
  .max(254)
  .transform((e) => e.trim().toLowerCase());

/** Random nonce for a new link (a new nonce = a new link; the old one stops working). */
export const newLinkNonce = () => randomBytes(16).toString("base64url");

/**
 * The link token: HMAC of the nonce with a key derived from APP_ENCRYPTION_KEY. The database
 * only holds the nonce and the token's SHA-256, so a copy of the database can't open links.
 * Rotating APP_ENCRYPTION_KEY therefore changes every link (docs/PRIVACY.md).
 */
export function shareToken(nonce: string, masterKey: string): string {
  const key = Buffer.from(
    hkdfSync("sha256", Buffer.from(masterKey, "base64"), "", "opennotetaker:share-link:v1", 32),
  );
  return createHmac("sha256", key).update(nonce).digest("base64url");
}

export const hashShareToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Shape check before touching the database (43 base64url chars). */
export const isShareTokenShape = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);

export type ShareViewer = { userId: string | null; email: string | null };

export type ShareDecision = "ok" | "expired" | "denied";

/**
 * Owner always. Anyone else: not after the expiry date; then anyone with the link when it's
 * public, otherwise only the people added.
 */
export function shareDecision(
  share: { userId: string; access: "restricted" | "anyone"; expiresAt?: Date | null },
  people: string[],
  viewer: ShareViewer,
  now = new Date(),
): ShareDecision {
  if (viewer.userId && viewer.userId === share.userId) return "ok";
  if (share.expiresAt && share.expiresAt.getTime() <= now.getTime()) return "expired";
  if (share.access === "anyone") return "ok";
  const email = viewer.email?.trim().toLowerCase();
  return email && people.includes(email) ? "ok" : "denied";
}

export const canViewShare = (...args: Parameters<typeof shareDecision>) =>
  shareDecision(...args) === "ok";

/** Expiry choices offered to the owner, in days (null = no expiry). */
export const SHARE_EXPIRY_DAYS = [null, 1, 7, 30] as const;
export type ShareExpiryDays = (typeof SHARE_EXPIRY_DAYS)[number];

export function expiryFromNow(days: ShareExpiryDays, now = new Date()): Date | null {
  return days === null ? null : new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

export type ShareViewRow = { email: string | null; visitorId: string; createdAt: Date };
export type ShareViewerSummary = {
  key: string;
  email: string | null;
  /** 1-based number among anonymous visitors ("Visitante 2"), null for named viewers. */
  anonymous: number | null;
  count: number;
  last: Date;
};

/**
 * Views → one row per viewer (by email when signed in, else by anonymous visitor id), most
 * recent first, plus totals.
 */
export function summarizeViews(rows: ShareViewRow[]): {
  total: number;
  viewers: ShareViewerSummary[];
} {
  const byKey = new Map<string, ShareViewerSummary>();
  const sorted = [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  let anon = 0;
  for (const r of sorted) {
    const key = r.email ? `e:${r.email}` : `v:${r.visitorId}`;
    const v = byKey.get(key);
    if (v) {
      v.count += 1;
      if (r.createdAt > v.last) v.last = r.createdAt;
    } else {
      byKey.set(key, {
        key,
        email: r.email,
        anonymous: r.email ? null : ++anon,
        count: 1,
        last: r.createdAt,
      });
    }
  }
  return {
    total: rows.length,
    viewers: [...byKey.values()].sort((a, b) => b.last.getTime() - a.last.getTime()),
  };
}

/**
 * Anonymous visitor id WITHOUT cookies and WITHOUT storing the IP: a keyed hash of the day, the
 * share, the IP and the browser string. The key is derived from APP_ENCRYPTION_KEY and the day
 * is part of the input, so the id can't be reversed and changes every day (counts of anonymous
 * visitors are approximate on purpose).
 */
export function anonymousVisitorId(
  input: { shareId: string; ip: string; userAgent: string; now?: Date },
  masterKey: string,
): string {
  const key = Buffer.from(
    hkdfSync("sha256", Buffer.from(masterKey, "base64"), "", "opennotetaker:share-visitor:v1", 32),
  );
  const day = (input.now ?? new Date()).toISOString().slice(0, 10);
  return createHmac("sha256", key)
    .update(`${day}\n${input.shareId}\n${input.ip}\n${input.userAgent.slice(0, 300)}`)
    .digest("base64url")
    .slice(0, 32);
}

/** Best-effort client IP from the proxy chain (only ever used inside the hash above). */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip") || "unknown";
}

/** A reload within this window doesn't count as a new view. */
export const VIEW_DEDUPE_MS = 30 * 60 * 1000;

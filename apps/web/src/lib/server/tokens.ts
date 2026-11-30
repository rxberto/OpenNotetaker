import { createHash, randomBytes } from "node:crypto";

export const TOKEN_PREFIX = "ont_";

/** Ingest tokens are shown once; only their SHA-256 is stored. */
export function generateIngestToken() {
  const token = `${TOKEN_PREFIX}${randomBytes(24).toString("base64url")}`;
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1]?.startsWith(TOKEN_PREFIX) ? match[1] : null;
}

/**
 * Fixed-window limiter, in memory (one web instance per deployment). Bounded: expired windows
 * are swept when the map reaches `maxKeys`, and if it's still full the oldest keys go, so
 * random keys from anonymous callers can't grow memory forever.
 */
export class RateLimiter {
  private hits = new Map<string, { windowStart: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60 * 60 * 1000,
    private readonly maxKeys = 10_000,
  ) {}

  get size() {
    return this.hits.size;
  }

  private sweep(now: number) {
    for (const [k, v] of this.hits) if (now - v.windowStart >= this.windowMs) this.hits.delete(k);
    for (const k of this.hits.keys()) {
      if (this.hits.size < this.maxKeys) break;
      this.hits.delete(k); // Map keeps insertion order: oldest first
    }
  }

  allow(key: string, now = Date.now()): boolean {
    const entry = this.hits.get(key);
    if (!entry || now - entry.windowStart >= this.windowMs) {
      if (!entry && this.hits.size >= this.maxKeys) this.sweep(now);
      this.hits.delete(key);
      this.hits.set(key, { windowStart: now, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= this.limit;
  }
}

import "server-only";
import { loadWebEnv } from "@opennotetaker/config";
import { schema } from "@opennotetaker/db";
import { and, count, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  DEFAULT_SHARE_PARTS,
  hashShareToken,
  isShareTokenShape,
  newLinkNonce,
  normalizeParts,
  type ShareParts,
  type ShareViewerSummary,
  shareToken,
  summarizeViews,
  VIEW_DEDUPE_MS,
} from "@/lib/sharing";

const S = schema.recordingShares;
const P = schema.recordingSharePeople;
const V = schema.recordingShareViews;

const masterKey = () => loadWebEnv().APP_ENCRYPTION_KEY;

/**
 * Link for the owner to copy. Absolute only with AUTH_URL (the configured public address);
 * otherwise a path that the owner's browser completes with its own origin. Never built from
 * request headers.
 */
export function shareUrl(token: string) {
  const base = (process.env.AUTH_URL ?? "").replace(/\/$/, "");
  return `${base}/s/${token}`;
}

export type OwnerShareState = {
  shared: boolean;
  access: "restricted" | "anyone";
  parts: ShareParts;
  expiresAt: Date | null;
  people: { email: string; views: number; last: Date | null }[];
  url: string | null;
  views: { total: number; viewers: ShareViewerSummary[] };
};

const EMPTY: OwnerShareState = {
  shared: false,
  access: "restricted",
  parts: DEFAULT_SHARE_PARTS,
  expiresAt: null,
  people: [],
  url: null,
  views: { total: 0, viewers: [] },
};

async function ownedRecording(userId: string, recordingId: string) {
  return getDb().query.recordings.findFirst({
    where: and(eq(schema.recordings.id, recordingId), eq(schema.recordings.userId, userId)),
    columns: { id: true, title: true },
  });
}

/** What the owner sees in the share dialog. Null if the recording isn't theirs. */
export async function ownerShareState(
  userId: string,
  recordingId: string,
): Promise<OwnerShareState | null> {
  if (!(await ownedRecording(userId, recordingId))) return null;
  const db = getDb();
  const share = await db.query.recordingShares.findFirst({ where: eq(S.recordingId, recordingId) });
  if (!share) return EMPTY;
  const [people, views] = await Promise.all([
    db.select({ email: P.email }).from(P).where(eq(P.shareId, share.id)).orderBy(P.createdAt),
    db
      .select({ email: V.email, visitorId: V.visitorId, createdAt: V.createdAt })
      .from(V)
      .where(eq(V.shareId, share.id))
      .orderBy(desc(V.createdAt))
      .limit(2000),
  ]);
  const summary = summarizeViews(views);
  return {
    shared: true,
    access: share.access,
    parts: normalizeParts(share.parts),
    expiresAt: share.expiresAt,
    people: people.map(({ email }) => {
      const v = summary.viewers.find((x) => x.email === email);
      return { email, views: v?.count ?? 0, last: v?.last ?? null };
    }),
    url: shareUrl(shareToken(share.linkNonce, masterKey())),
    views: summary,
  };
}

/** Creates the share (restricted, nobody added, default parts) if it doesn't exist yet. */
export async function ensureShare(userId: string, recordingId: string) {
  if (!(await ownedRecording(userId, recordingId))) return null;
  const db = getDb();
  const existing = await db.query.recordingShares.findFirst({
    where: eq(S.recordingId, recordingId),
  });
  if (existing) return existing;
  const nonce = newLinkNonce();
  const [row] = await db
    .insert(S)
    .values({
      recordingId,
      userId,
      linkNonce: nonce,
      tokenHash: hashShareToken(shareToken(nonce, masterKey())),
      parts: DEFAULT_SHARE_PARTS,
    })
    .onConflictDoNothing()
    .returning();
  return (
    row ?? (await db.query.recordingShares.findFirst({ where: eq(S.recordingId, recordingId) }))
  );
}

/** New link: the old one stops working at once. */
export function rotatedLink() {
  const nonce = newLinkNonce();
  return { linkNonce: nonce, tokenHash: hashShareToken(shareToken(nonce, masterKey())) };
}

export type ResolvedShare = {
  share: typeof S.$inferSelect;
  parts: ShareParts;
  people: string[];
};

/** Link token → share (or null for anything unknown or malformed: always a plain 404). */
export async function resolveShare(token: string): Promise<ResolvedShare | null> {
  if (!isShareTokenShape(token)) return null;
  const db = getDb();
  const share = await db.query.recordingShares.findFirst({
    where: eq(S.tokenHash, hashShareToken(token)),
  });
  if (!share) return null;
  const people = await db.select({ email: P.email }).from(P).where(eq(P.shareId, share.id));
  return { share, parts: normalizeParts(share.parts), people: people.map((p) => p.email) };
}

/** Logs an opening unless the same person/visitor opened it in the last 30 minutes. */
export async function recordShareView(shareId: string, email: string | null, visitorId: string) {
  const db = getDb();
  const since = new Date(Date.now() - VIEW_DEDUPE_MS);
  const recent = await db.query.recordingShareViews.findFirst({
    where: and(
      eq(V.shareId, shareId),
      gt(V.createdAt, since),
      email ? eq(V.email, email) : and(isNull(V.email), eq(V.visitorId, visitorId)),
    ),
    columns: { id: true },
  });
  if (recent) return false;
  await db.insert(V).values({ shareId, email, visitorId });
  return true;
}

/** Sign-in gate for people who aren't on ALLOWED_EMAILS: someone shared something with them. */
export async function emailHasShares(email: string) {
  const row = await getDb().query.recordingSharePeople.findFirst({
    where: eq(P.email, email.trim().toLowerCase()),
    columns: { shareId: true },
  });
  return !!row;
}

/** "Shared with me": recordings other people shared with this email. */
export async function sharedWithEmail(email: string) {
  const db = getDb();
  const rows = await db
    .select({
      nonce: S.linkNonce,
      sharedAt: P.createdAt,
      title: schema.recordings.title,
      recordedAt: schema.recordings.recordedAt,
      durationS: schema.recordings.durationS,
      owner: schema.users.name,
      recordingId: S.recordingId,
    })
    .from(P)
    .innerJoin(S, eq(S.id, P.shareId))
    .innerJoin(schema.recordings, eq(schema.recordings.id, S.recordingId))
    .innerJoin(schema.users, eq(schema.users.id, S.userId))
    .where(eq(P.email, email.trim().toLowerCase()))
    .orderBy(desc(P.createdAt));
  const ids = rows.map((r) => r.recordingId);
  const analyses = ids.length
    ? await db
        .select({ recordingId: schema.analyses.recordingId, data: schema.analyses.data })
        .from(schema.analyses)
        .where(inArray(schema.analyses.recordingId, ids))
    : [];
  const key = masterKey();
  return rows.map((r) => ({
    url: `/s/${shareToken(r.nonce, key)}`,
    title:
      r.title ??
      (analyses.find((a) => a.recordingId === r.recordingId)?.data as { title?: string } | null)
        ?.title ??
      null,
    recordedAt: r.recordedAt,
    durationS: r.durationS,
    owner: r.owner,
    sharedAt: r.sharedAt,
  }));
}

export type OwnerShareRow = {
  recordingId: string;
  title: string | null;
  access: "restricted" | "anyone";
  expiresAt: Date | null;
  people: number;
  views: number;
  lastView: Date | null;
  createdAt: Date;
};

/** Everything the user is sharing (Settings → Sharing), newest first. */
export async function listOwnerShares(userId: string): Promise<OwnerShareRow[]> {
  const db = getDb();
  const shares = await db
    .select({
      id: S.id,
      recordingId: S.recordingId,
      access: S.access,
      expiresAt: S.expiresAt,
      createdAt: S.createdAt,
      title: schema.recordings.title,
    })
    .from(S)
    .innerJoin(schema.recordings, eq(schema.recordings.id, S.recordingId))
    .where(eq(S.userId, userId))
    .orderBy(desc(S.createdAt));
  if (shares.length === 0) return [];
  const ids = shares.map((x) => x.id);
  const recIds = shares.map((x) => x.recordingId);
  const [people, views, analyses] = await Promise.all([
    db
      .select({ id: P.shareId, n: count() })
      .from(P)
      .where(inArray(P.shareId, ids))
      .groupBy(P.shareId),
    db
      .select({ id: V.shareId, n: count(), last: sql<Date | null>`max(${V.createdAt})` })
      .from(V)
      .where(inArray(V.shareId, ids))
      .groupBy(V.shareId),
    db
      .select({ recordingId: schema.analyses.recordingId, data: schema.analyses.data })
      .from(schema.analyses)
      .where(inArray(schema.analyses.recordingId, recIds)),
  ]);
  return shares.map((x) => {
    const v = views.find((r) => r.id === x.id);
    return {
      recordingId: x.recordingId,
      title:
        x.title ??
        (analyses.find((a) => a.recordingId === x.recordingId)?.data as { title?: string } | null)
          ?.title ??
        null,
      access: x.access,
      expiresAt: x.expiresAt,
      people: people.find((r) => r.id === x.id)?.n ?? 0,
      views: v?.n ?? 0,
      lastView: v?.last ? new Date(v.last) : null,
      createdAt: x.createdAt,
    };
  });
}

/** Ids of the recordings this user shares (for the "Shared" badge in lists). */
export async function sharedRecordingIds(userId: string): Promise<Set<string>> {
  const rows = await getDb().select({ id: S.recordingId }).from(S).where(eq(S.userId, userId));
  return new Set(rows.map((r) => r.id));
}

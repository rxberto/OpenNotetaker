import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { schema } from "@opennotetaker/db";
import type { StoredAnalysis } from "@opennotetaker/prompts";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { CalendarItem } from "@/lib/calendar";
import { getDb } from "@/lib/db";

export const FEED_PREFIX = "cal_";
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** New private subscription token (replaces the previous one). Only its hash is stored. */
export async function rotateCalendarFeed(userId: string): Promise<string> {
  const token = `${FEED_PREFIX}${randomBytes(24).toString("base64url")}`;
  const db = getDb();
  await db
    .insert(schema.userSettings)
    .values({ userId, calendarFeedHash: hash(token) })
    .onConflictDoUpdate({
      target: schema.userSettings.userId,
      set: { calendarFeedHash: hash(token) },
    });
  await db
    .insert(schema.auditLog)
    .values({ userId, action: "calendar_feed.created", target: "calendar" });
  return token;
}

export async function revokeCalendarFeed(userId: string) {
  const db = getDb();
  await db
    .update(schema.userSettings)
    .set({ calendarFeedHash: null })
    .where(eq(schema.userSettings.userId, userId));
  await db
    .insert(schema.auditLog)
    .values({ userId, action: "calendar_feed.revoked", target: "calendar" });
}

export async function userForFeedToken(token: string): Promise<string | null> {
  if (!token.startsWith(FEED_PREFIX) || token.length > 100) return null;
  const row = await getDb().query.userSettings.findFirst({
    where: eq(schema.userSettings.calendarFeedHash, hash(token)),
    columns: { userId: true },
  });
  return row?.userId ?? null;
}

export async function hasCalendarFeed(userId: string): Promise<boolean> {
  const row = await getDb().query.userSettings.findFirst({
    where: and(
      eq(schema.userSettings.userId, userId),
      isNotNull(schema.userSettings.calendarFeedHash),
    ),
    columns: { userId: true },
  });
  return !!row;
}

/**
 * Every dated item of the user: open tasks with a due date and deadlines from the analyses
 * (a deadline on the same day as a task of the same recording is the same thing: kept once).
 */
export async function calendarItems(userId: string, origin: string): Promise<CalendarItem[]> {
  const db = getDb();
  const recs = await db.query.recordings.findMany({
    where: and(eq(schema.recordings.userId, userId), eq(schema.recordings.status, "done")),
    columns: { id: true, title: true },
    orderBy: desc(schema.recordings.recordedAt),
    limit: 500,
  });
  if (!recs.length) return [];
  const ids = recs.map((r) => r.id);
  const [tasks, analyses] = await Promise.all([
    db.query.actionItems.findMany({
      where: and(
        inArray(schema.actionItems.recordingId, ids),
        eq(schema.actionItems.status, "open"),
        isNotNull(schema.actionItems.dueDate),
      ),
    }),
    db.query.analyses.findMany({
      where: inArray(schema.analyses.recordingId, ids),
      orderBy: desc(schema.analyses.createdAt),
      columns: { recordingId: true, data: true },
    }),
  ]);
  const titleOf = (id: string) => recs.find((r) => r.id === id)?.title ?? "Grabación";
  const items: CalendarItem[] = tasks.map((t) => ({
    uid: `task-${t.id}`,
    title: `✅ ${t.text}${t.owner ? ` (${t.owner})` : ""}`,
    date: t.dueDate as string,
    description: titleOf(t.recordingId),
    url: `${origin}/recordings/${t.recordingId}`,
  }));
  const seen = new Set<string>();
  for (const a of analyses) {
    if (seen.has(a.recordingId)) continue; // latest analysis only
    seen.add(a.recordingId);
    const data = a.data as StoredAnalysis;
    data.deadlines.forEach((d, i) => {
      if (!d.date) return;
      if (tasks.some((t) => t.recordingId === a.recordingId && t.dueDate === d.date)) return;
      items.push({
        uid: `deadline-${a.recordingId}-${i}`,
        title: `⏰ ${d.text}`,
        date: d.date,
        description: `${titleOf(a.recordingId)} · ${d.date_text}`,
        url: `${origin}/recordings/${a.recordingId}${d.t != null ? `?t=${Math.floor(d.t)}` : ""}`,
      });
    });
  }
  return items;
}

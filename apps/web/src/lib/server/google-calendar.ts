import "server-only";
import { loadWebEnv } from "@opennotetaker/config";
import { openIntegrationTokens, schema, updateIntegrationTokens } from "@opennotetaker/db";
import type { StoredAnalysis } from "@opennotetaker/prompts";
import {
  CalendarError,
  calendarEventId,
  FakeCalendar,
  GoogleAuthError,
  GoogleCalendarClient,
  refreshGoogleTokens,
} from "@opennotetaker/providers";
import { and, desc, eq } from "drizzle-orm";
import { meetingUid } from "@/lib/calendar";
import { getDb } from "@/lib/db";
import { googleClient, googleServices } from "./google";

/**
 * "Add to Google Calendar", one confirmed item at a time. The item is always rebuilt on the
 * server from the user's own data (the browser only sends its uid), the event goes into the
 * app's own "OpenNotetaker" calendar, and the same item updates its event instead of duplicating.
 */
const masterKey = () => process.env.APP_ENCRYPTION_KEY as string;
const fixtures = () => process.env.AI_PROVIDERS === "fixtures";
let fake: FakeCalendar | undefined;

export class CalendarAddError extends Error {
  constructor(readonly code: "not_connected" | "reauth" | "not_found" | "failed") {
    super(code);
  }
}

export interface ResolvedItem {
  uid: string;
  title: string;
  date: string;
  description: string;
  path: string;
  time?: string;
  durationMin?: number;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const TASK_UID = new RegExp(`^task-(${UUID})$`);
const DEADLINE_UID = new RegExp(`^deadline-(${UUID})-(\\d{1,3})$`);
const MEETING_UID = new RegExp(`^meeting-(${UUID})-([0-9a-f]{8})$`);

/** The dated task or deadline behind a uid, only if it belongs to this user. */
export async function resolveCalendarItem(
  userId: string,
  uid: string,
): Promise<ResolvedItem | null> {
  const db = getDb();
  const task = TASK_UID.exec(uid);
  if (task) {
    const [row] = await db
      .select({
        text: schema.actionItems.text,
        owner: schema.actionItems.owner,
        dueDate: schema.actionItems.dueDate,
        recordingId: schema.actionItems.recordingId,
        title: schema.recordings.title,
      })
      .from(schema.actionItems)
      .innerJoin(schema.recordings, eq(schema.recordings.id, schema.actionItems.recordingId))
      .where(
        and(eq(schema.actionItems.id, task[1] as string), eq(schema.recordings.userId, userId)),
      );
    if (!row?.dueDate) return null;
    return {
      uid,
      title: `✅ ${row.text}${row.owner ? ` (${row.owner})` : ""}`,
      date: row.dueDate,
      description: row.title ?? "Grabación",
      path: `/recordings/${row.recordingId}`,
    };
  }
  const deadline = DEADLINE_UID.exec(uid);
  if (deadline) {
    const recordingId = deadline[1] as string;
    const rec = await db.query.recordings.findFirst({
      where: and(eq(schema.recordings.id, recordingId), eq(schema.recordings.userId, userId)),
      columns: { title: true },
    });
    if (!rec) return null;
    const analysis = await db.query.analyses.findFirst({
      where: eq(schema.analyses.recordingId, recordingId),
      orderBy: desc(schema.analyses.createdAt),
      columns: { data: true },
    });
    const d = (analysis?.data as StoredAnalysis | undefined)?.deadlines[Number(deadline[2])];
    if (!d?.date) return null;
    return {
      uid,
      title: `⏰ ${d.text}`,
      date: d.date,
      description: `${rec.title ?? "Grabación"} · ${d.date_text}`,
      path: `/recordings/${recordingId}${d.t != null ? `?t=${Math.floor(d.t)}` : ""}`,
    };
  }
  const meeting = MEETING_UID.exec(uid);
  if (meeting) {
    const recordingId = meeting[1] as string;
    const rec = await db.query.recordings.findFirst({
      where: and(eq(schema.recordings.id, recordingId), eq(schema.recordings.userId, userId)),
      columns: { title: true },
    });
    if (!rec) return null;
    const analysis = await db.query.analyses.findFirst({
      where: eq(schema.analyses.recordingId, recordingId),
      orderBy: desc(schema.analyses.createdAt),
      columns: { data: true },
    });
    // Matched by content (see meetingUid): a reordered list can't swap meetings.
    const m = ((analysis?.data as StoredAnalysis | undefined)?.meetings ?? []).find(
      (x) => meetingUid(recordingId, x) === uid,
    );
    if (!m?.date || !/^\d{4}-\d{2}-\d{2}$/.test(m.date)) return null;
    return {
      uid,
      title: `📅 ${m.title}`,
      date: m.date,
      ...(m.time ? { time: m.time } : {}),
      ...(m.duration_min ? { durationMin: m.duration_min } : {}),
      description: `${rec.title ?? "Grabación"} · ${m.when_text}`,
      path: `/recordings/${recordingId}${m.t != null ? `?t=${Math.floor(m.t)}` : ""}`,
    };
  }
  return null;
}

/** Calendar client with the user's (refreshed) token; a dead grant flips the integration. */
async function calendarClient(userId: string): Promise<GoogleCalendarClient> {
  if (fixtures()) {
    fake ??= new FakeCalendar("fixture");
    return new GoogleCalendarClient(async () => "fixture", fake.fetch);
  }
  const db = getDb();
  const row = await db.query.integrations.findFirst({
    where: and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, "google")),
  });
  if (!row) throw new CalendarAddError("not_connected");
  let tokens = openIntegrationTokens(row, masterKey());
  return new GoogleCalendarClient(async () => {
    if (tokens.expiresAt - Date.now() > 5 * 60_000) return tokens.accessToken;
    try {
      const next = await refreshGoogleTokens(googleClient(), tokens.refreshToken);
      tokens = {
        accessToken: next.accessToken,
        refreshToken: next.refreshToken,
        expiresAt: next.expiresAt,
        clientId: "google",
      };
      await updateIntegrationTokens(db, masterKey(), userId, "google", tokens);
      return tokens.accessToken;
    } catch (err) {
      if (err instanceof GoogleAuthError && err.reauth) {
        await db
          .update(schema.integrations)
          .set({ status: "reauth", updatedAt: new Date() })
          .where(eq(schema.integrations.id, row.id));
        throw new CalendarAddError("reauth");
      }
      throw err;
    }
  });
}

export async function addToGoogleCalendar(userId: string, rawUid: string, origin: string) {
  // One canonical spelling per item: event ids and calendar_links are keyed by it.
  const uid = rawUid.toLowerCase();
  const g = await googleServices(userId);
  if (!g.calendar) throw new CalendarAddError("not_connected");
  if (g.status === "reauth") throw new CalendarAddError("reauth");
  const item = await resolveCalendarItem(userId, uid);
  if (!item) throw new CalendarAddError("not_found");

  const db = getDb();
  const client = await calendarClient(userId);
  const settings = await db.query.userSettings.findFirst({
    where: eq(schema.userSettings.userId, userId),
    columns: { googleCalendarId: true },
  });
  try {
    const calendarId = await client.ensureCalendar(
      settings?.googleCalendarId ?? null,
      loadWebEnv().DEFAULT_TIMEZONE,
    );
    if (calendarId !== settings?.googleCalendarId) {
      await db
        .insert(schema.userSettings)
        .values({ userId, googleCalendarId: calendarId })
        .onConflictDoUpdate({
          target: schema.userSettings.userId,
          set: { googleCalendarId: calendarId },
        });
    }
    const url = `${origin}${item.path}`;
    const event = await client.upsertAllDayEvent(calendarId, {
      id: calendarEventId(userId, uid),
      summary: item.title,
      date: item.date,
      description: `${item.description}\n${url}`,
      sourceUrl: url,
      ...(item.time
        ? {
            time: item.time,
            durationMin: item.durationMin ?? 60,
            timeZone: loadWebEnv().DEFAULT_TIMEZONE,
          }
        : {}),
    });
    await db
      .insert(schema.calendarLinks)
      .values({ userId, itemUid: uid, eventId: event.id, htmlLink: event.htmlLink })
      .onConflictDoUpdate({
        target: [schema.calendarLinks.userId, schema.calendarLinks.itemUid],
        set: { eventId: event.id, htmlLink: event.htmlLink, updatedAt: new Date() },
      });
    await db
      .insert(schema.auditLog)
      .values({ userId, action: `calendar.event.${event.action}`, target: "google_calendar" });
    return { htmlLink: event.htmlLink, action: event.action };
  } catch (err) {
    if (err instanceof CalendarAddError) throw err;
    if (err instanceof CalendarError && err.status === 401) throw new CalendarAddError("reauth");
    throw new CalendarAddError("failed");
  }
}

/** Items already sent to Google Calendar (uid → event link), for the "added" state. */
export async function listCalendarLinks(userId: string): Promise<Record<string, string | null>> {
  const rows = await getDb().query.calendarLinks.findMany({
    where: eq(schema.calendarLinks.userId, userId),
    columns: { itemUid: true, htmlLink: true },
  });
  return Object.fromEntries(rows.map((r) => [r.itemUid, r.htmlLink]));
}

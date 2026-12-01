import { createHash } from "node:crypto";
import { z } from "zod";

/**
 * Google Calendar v3 over fetch, limited to what "Add to Google Calendar" needs. With the
 * `calendar.app.created` scope the app can only see and edit the secondary calendar it created
 * ("OpenNotetaker"), never the user's other calendars. Events are only ever created after the
 * user confirms them one by one (the web asks first).
 */
export const CALENDAR_API = "https://www.googleapis.com/calendar/v3";
export const CALENDAR_NAME = "OpenNotetaker";

type Fetch = typeof fetch;

export class CalendarError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CalendarError";
  }
}

/**
 * Deterministic event id for one item of one user: Google accepts client ids made of base32hex
 * characters (a–v, 0–9), 5–1024 long. A hex SHA-256 fits, so adding the same task twice can
 * never create two events.
 */
export const calendarEventId = (userId: string, itemUid: string) =>
  createHash("sha256").update(`${userId}:${itemUid}`).digest("hex");

const Event = z.object({ id: z.string(), htmlLink: z.string().url().optional() });
export type CalendarEventResult = {
  id: string;
  htmlLink: string | null;
  action: "created" | "updated";
};

function nextDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" "HH:MM" + minutes → "YYYY-MM-DDTHH:MM:SS" (local wall-clock, no zone). */
export function addMinutesLocal(date: string, time: string, minutes: number): string {
  const d = new Date(new Date(`${date}T${time}:00Z`).getTime() + minutes * 60_000);
  return d.toISOString().slice(0, 19);
}

export class GoogleCalendarClient {
  private readonly fetchImpl: Fetch;

  constructor(
    private readonly getAccessToken: () => Promise<string>,
    fetchImpl?: Fetch,
  ) {
    this.fetchImpl = fetchImpl ?? fetch;
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const token = await this.getAccessToken();
    let res: Response;
    try {
      res = await this.fetchImpl(`${CALENDAR_API}${path}`, {
        ...init,
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          ...(init.headers ?? {}),
        },
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new CalendarError(`Calendar request failed: ${(err as Error).name}`, 0);
    }
    return res;
  }

  /** The app's own calendar: reuses `knownId` if it still exists, otherwise creates it. */
  async ensureCalendar(knownId: string | null, timeZone: string): Promise<string> {
    if (knownId) {
      const res = await this.request(`/calendars/${encodeURIComponent(knownId)}`);
      if (res.ok) return knownId;
      if (res.status !== 404 && res.status !== 410) {
        throw new CalendarError(`Calendar API error (${res.status})`, res.status);
      }
    }
    const res = await this.request("/calendars", {
      method: "POST",
      body: JSON.stringify({
        summary: CALENDAR_NAME,
        description: "Tareas y plazos de tus grabaciones (OpenNotetaker).",
        timeZone,
      }),
    });
    if (!res.ok) throw new CalendarError(`Calendar API error (${res.status})`, res.status);
    return z.object({ id: z.string() }).parse(await res.json()).id;
  }

  /** Creates the all-day event, or updates it (and un-cancels it) if it already exists. */
  async upsertAllDayEvent(
    calendarId: string,
    e: {
      id: string;
      summary: string;
      date: string;
      description?: string;
      sourceUrl?: string;
      /** HH:MM local time + minutes: a timed event (a meeting) instead of an all-day one. */
      time?: string;
      durationMin?: number;
      timeZone?: string;
    },
  ): Promise<CalendarEventResult> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) throw new CalendarError("Invalid date", 400);
    const body = {
      summary: e.summary.slice(0, 250),
      description: e.description?.slice(0, 4000),
      ...(e.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)
        ? {
            start: { dateTime: `${e.date}T${e.time}:00`, timeZone: e.timeZone ?? "UTC" },
            end: {
              dateTime: addMinutesLocal(e.date, e.time, e.durationMin ?? 60),
              timeZone: e.timeZone ?? "UTC",
            },
            transparency: "opaque", // a meeting blocks the slot
          }
        : {
            start: { date: e.date },
            end: { date: nextDay(e.date) }, // exclusive end: a one-day all-day event
            transparency: "transparent", // a deadline doesn't block the day
          }),
      status: "confirmed",
      ...(e.sourceUrl ? { source: { title: "OpenNotetaker", url: e.sourceUrl } } : {}),
    };
    const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
    const created = await this.request(base, {
      method: "POST",
      body: JSON.stringify({ id: e.id, ...body }),
    });
    if (created.ok) {
      const ev = Event.parse(await created.json());
      return { id: ev.id, htmlLink: ev.htmlLink ?? null, action: "created" };
    }
    if (created.status !== 409) {
      throw new CalendarError(`Calendar API error (${created.status})`, created.status);
    }
    const patched = await this.request(`${base}/${encodeURIComponent(e.id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    if (!patched.ok) {
      throw new CalendarError(`Calendar API error (${patched.status})`, patched.status);
    }
    const ev = Event.parse(await patched.json());
    return { id: ev.id, htmlLink: ev.htmlLink ?? null, action: "updated" };
  }
}

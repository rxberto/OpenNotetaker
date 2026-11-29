import { randomUUID } from "node:crypto";
import { CALENDAR_API } from "./google-calendar";

/** In-memory stand-in for the Calendar v3 endpoints GoogleCalendarClient uses (tests, fixtures). */
export class FakeCalendar {
  calendars = new Map<string, { summary: string }>();
  events = new Map<string, Record<string, unknown>>();
  calls: string[] = [];

  constructor(readonly token = "fake-access-token") {}

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = (init?.method ?? "GET").toUpperCase();
    this.calls.push(`${method} ${url.pathname}`);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    if (!url.href.startsWith(CALENDAR_API)) throw new Error(`FakeCalendar: unexpected ${url.href}`);
    if (new Headers(init?.headers).get("authorization") !== `Bearer ${this.token}`) {
      return json({ error: { code: 401 } }, 401);
    }
    const path = url.pathname.replace(new URL(CALENDAR_API).pathname, "");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (path === "/calendars" && method === "POST") {
      const id = `${randomUUID()}@group.calendar.google.com`;
      this.calendars.set(id, { summary: body.summary });
      return json({ id, summary: body.summary });
    }
    const cal = /^\/calendars\/([^/]+)$/.exec(path);
    if (cal && method === "GET") {
      const id = decodeURIComponent(cal[1] as string);
      return this.calendars.has(id) ? json({ id }) : json({ error: { code: 404 } }, 404);
    }
    const ev = /^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(path);
    if (ev) {
      const calendarId = decodeURIComponent(ev[1] as string);
      if (!this.calendars.has(calendarId)) return json({ error: { code: 404 } }, 404);
      const key = (id: string) => `${calendarId}/${id}`;
      const link = (id: string) => `https://www.google.com/calendar/event?eid=${id.slice(0, 16)}`;
      if (method === "POST") {
        if (this.events.has(key(body.id))) return json({ error: { code: 409 } }, 409);
        this.events.set(key(body.id), body);
        return json({ id: body.id, htmlLink: link(body.id) });
      }
      const id = decodeURIComponent(ev[2] ?? "");
      if (method === "PATCH" && this.events.has(key(id))) {
        this.events.set(key(id), { ...this.events.get(key(id)), ...body });
        return json({ id, htmlLink: link(id) });
      }
      return json({ error: { code: 404 } }, 404);
    }
    return json({ error: { code: 400 } }, 400);
  };
}

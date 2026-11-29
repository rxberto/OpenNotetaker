import { describe, expect, it } from "vitest";
import { FakeCalendar } from "./fake-calendar";
import { CalendarError, calendarEventId, GoogleCalendarClient } from "./google-calendar";

const setup = () => {
  const fake = new FakeCalendar();
  return { fake, cal: new GoogleCalendarClient(async () => fake.token, fake.fetch) };
};

describe("Google Calendar client", () => {
  it("derives valid, stable, per-user event ids", () => {
    const id = calendarEventId("user-1", "task-abc");
    expect(id).toMatch(/^[a-v0-9]{5,1024}$/);
    expect(calendarEventId("user-1", "task-abc")).toBe(id);
    expect(calendarEventId("user-2", "task-abc")).not.toBe(id);
  });

  it("creates its own calendar once and recreates it if the user deleted it", async () => {
    const { fake, cal } = setup();
    const id = await cal.ensureCalendar(null, "Europe/Madrid");
    expect(fake.calendars.get(id)?.summary).toBe("OpenNotetaker");
    expect(await cal.ensureCalendar(id, "Europe/Madrid")).toBe(id);
    fake.calendars.delete(id);
    const again = await cal.ensureCalendar(id, "Europe/Madrid");
    expect(again).not.toBe(id);
  });

  it("adds an all-day event and updates it instead of duplicating", async () => {
    const { fake, cal } = setup();
    const calendarId = await cal.ensureCalendar(null, "Europe/Madrid");
    const id = calendarEventId("u", "task-1");
    const first = await cal.upsertAllDayEvent(calendarId, {
      id,
      summary: "Enviar propuesta",
      date: "2026-12-31",
      sourceUrl: "https://notes.example.com/recordings/r1",
    });
    expect(first.action).toBe("created");
    expect(first.htmlLink).toMatch(/^https:\/\//);
    const ev = fake.events.get(`${calendarId}/${id}`) as {
      start: { date: string };
      end: { date: string };
    };
    expect(ev.start.date).toBe("2026-12-31");
    expect(ev.end.date).toBe("2027-01-01"); // exclusive end
    const second = await cal.upsertAllDayEvent(calendarId, {
      id,
      summary: "Enviar propuesta v2",
      date: "2027-01-02",
    });
    expect(second.action).toBe("updated");
    expect(fake.events.size).toBe(1);
  });

  it("rejects bad dates and surfaces API errors without content", async () => {
    const { cal } = setup();
    await expect(
      cal.upsertAllDayEvent("c", { id: "abcde", summary: "x", date: "mañana" }),
    ).rejects.toBeInstanceOf(CalendarError);
    const denied = new GoogleCalendarClient(async () => "wrong", new FakeCalendar().fetch);
    const err = await denied.ensureCalendar(null, "UTC").catch((e) => e);
    expect(err.status).toBe(401);
  });
});

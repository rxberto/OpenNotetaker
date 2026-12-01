import { describe, expect, it } from "vitest";
import { buildIcs, googleCalendarUrl, icsEscape, icsFold, meetingUid } from "./calendar";

const item = {
  uid: "deadline-abc-0",
  title: "Integración con el ERP; entregar, sí",
  date: "2027-01-15",
  description: "Reunión semanal con Acme",
  url: "https://notes.example.com/recordings/abc?t=1985",
};

describe("ics", () => {
  it("escapes text per RFC 5545", () => {
    expect(icsEscape("a;b,c\\d\ne")).toBe("a\\;b\\,c\\\\d\\ne");
  });

  it("folds long lines at 75 octets without splitting characters", () => {
    const folded = icsFold(`SUMMARY:${"á".repeat(60)}`);
    for (const line of folded.split("\r\n"))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(`SUMMARY:${"á".repeat(60)}`);
  });

  it("builds all-day events with stable UIDs and CRLF line endings", () => {
    const ics = buildIcs([item, { ...item, uid: "bad", date: "no-date" }], {
      name: "OpenNotetaker",
      now: new Date("2026-11-28T10:00:00Z"),
      refreshHours: 6,
    });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART;VALUE=DATE:20270115\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20270116\r\n");
    expect(ics).toContain("UID:deadline-abc-0@opennotetaker");
    expect(ics).toContain("SUMMARY:Integración con el ERP\\; entregar\\, sí");
    expect(ics).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT6H");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1); // invalid dates are skipped
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/\n/);
  });
});

describe("googleCalendarUrl", () => {
  it("pre-fills an all-day event for the user to confirm", () => {
    const url = new URL(googleCalendarUrl(item));
    expect(url.origin).toBe("https://calendar.google.com");
    expect(url.searchParams.get("action")).toBe("TEMPLATE");
    expect(url.searchParams.get("dates")).toBe("20270115/20270116");
    expect(url.searchParams.get("details")).toContain("?t=1985");
  });

  it("handles month and year rollover", () => {
    expect(
      new URL(googleCalendarUrl({ ...item, date: "2026-12-31" })).searchParams.get("dates"),
    ).toBe("20261231/20270101");
  });
});

describe("timed events (follow-up meetings)", () => {
  const meeting = {
    uid: "meeting-x-0",
    title: "Revisión del piloto",
    date: "2026-12-14",
    time: "11:00",
    durationMin: 45,
  };
  it("ICS gets a start and end time and blocks the slot", () => {
    const ics = buildIcs([meeting], { name: "x", now: new Date("2026-11-30T00:00:00Z") });
    expect(ics).toContain("DTSTART:20261214T110000");
    expect(ics).toContain("DTEND:20261214T114500");
    expect(ics).toContain("TRANSP:OPAQUE");
  });
  it("the Google link carries the time range", () => {
    expect(googleCalendarUrl(meeting)).toContain("dates=20261214T110000%2F20261214T114500");
  });
  it("an invalid time falls back to an all-day event", () => {
    const ics = buildIcs([{ ...meeting, time: "25:00" }], { name: "x" });
    expect(ics).toContain("DTSTART;VALUE=DATE:20261214");
  });
});

describe("meetingUid", () => {
  const m = { title: "Revisión", date: "2026-12-14", time: "11:00" };
  it("depends on the meeting, not on its position", () => {
    expect(meetingUid("r", m)).toBe(meetingUid("r", { ...m }));
    expect(meetingUid("r", m)).not.toBe(meetingUid("r", { ...m, time: "12:00" }));
    expect(meetingUid("r", m)).toMatch(/^meeting-r-[0-9a-f]{8}$/);
  });
});

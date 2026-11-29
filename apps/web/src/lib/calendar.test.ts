import { describe, expect, it } from "vitest";
import { buildIcs, googleCalendarUrl, icsEscape, icsFold } from "./calendar";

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

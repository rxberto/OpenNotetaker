import { describe, expect, it } from "vitest";
import { customRange, groupKey, presetRange, zonedMidnight } from "./date-ranges";

const TZ = "Europe/Madrid";
// Sunday 29 Nov 2026, 16:37 in Madrid (15:37 UTC).
const now = new Date("2026-11-29T15:37:00Z");

describe("date ranges in the user's time zone", () => {
  it("midnight in Madrid is 23:00 UTC the day before in winter, 22:00 in summer", () => {
    expect(zonedMidnight(2026, 11, 29, TZ).toISOString()).toBe("2026-11-28T23:00:00.000Z");
    expect(zonedMidnight(2026, 7, 1, TZ).toISOString()).toBe("2026-06-30T22:00:00.000Z");
  });

  it("today, this week (from Monday) and this month", () => {
    expect(presetRange("today", now, TZ)).toEqual({
      from: new Date("2026-11-28T23:00:00Z"),
      to: new Date("2026-11-29T23:00:00Z"),
    });
    expect(presetRange("week", now, TZ).from.toISOString()).toBe("2026-11-22T23:00:00.000Z"); // Mon 23
    expect(presetRange("month", now, TZ).from.toISOString()).toBe("2026-10-31T23:00:00.000Z"); // 1 Nov
  });

  it("custom ranges include both days and ignore bad input", () => {
    expect(customRange("2026-11-01", "2026-11-15", TZ)).toEqual({
      from: new Date("2026-10-31T23:00:00Z"),
      to: new Date("2026-11-15T23:00:00Z"),
    });
    expect(customRange("nope", undefined, TZ)).toEqual({});
  });

  it("groups by today, yesterday, this week and month", () => {
    expect(groupKey(new Date("2026-11-29T08:00:00Z"), now, TZ)).toBe("today");
    expect(groupKey(new Date("2026-11-28T23:30:00Z"), now, TZ)).toBe("today"); // 00:30 Madrid
    expect(groupKey(new Date("2026-11-28T10:00:00Z"), now, TZ)).toBe("yesterday");
    expect(groupKey(new Date("2026-11-24T10:00:00Z"), now, TZ)).toBe("week");
    expect(groupKey(new Date("2026-11-20T10:00:00Z"), now, TZ)).toBe("month:2026-11");
    expect(groupKey(new Date("2026-10-31T23:30:00Z"), now, TZ)).toBe("month:2026-11"); // 1 Nov 00:30
  });
});

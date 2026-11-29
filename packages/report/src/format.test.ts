import { describe, expect, it } from "vitest";
import { daysUntil, formatClock, formatDuration, formatEur, formatIsoDate } from "./format";

describe("format helpers", () => {
  it("formats durations", () => {
    expect(formatDuration(3128)).toBe("52 min");
    expect(formatDuration(3900)).toBe("1 h 05 min");
    expect(formatDuration(42)).toBe("42 s");
    expect(formatDuration(null)).toBe("—");
  });

  it("formats clocks", () => {
    expect(formatClock(512)).toBe("08:32");
    expect(formatClock(3725)).toBe("1:02:05");
  });

  it("formats ISO dates without time-zone drift", () => {
    expect(formatIsoDate("2026-12-05")).toMatch(/5 dic/);
  });

  it("formats small costs with 3 decimals", () => {
    expect(formatEur(0.034).replace(/\s/g, " ")).toBe("0,034 €");
    expect(formatEur(1.5).replace(/\s/g, " ")).toBe("1,50 €");
  });

  it("counts days until a date in the user's time zone", () => {
    const now = new Date("2026-11-28T23:30:00Z"); // already 29 Nov in Madrid
    expect(daysUntil("2026-12-05", now, "Europe/Madrid")).toBe(6);
    expect(daysUntil("2026-11-28", now, "Europe/Madrid")).toBe(-1);
  });
});

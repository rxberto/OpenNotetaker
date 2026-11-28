import { describe, expect, it } from "vitest";
import { dayPart, firstName, initials } from "./greeting";

describe("dayPart", () => {
  it("uses the given time zone, not the server's", () => {
    // 12:30 UTC = 13:30 in Madrid (winter) → morning; 13:30 UTC = 14:30 → afternoon
    expect(dayPart(new Date("2026-11-28T12:30:00Z"), "Europe/Madrid")).toBe("morning");
    expect(dayPart(new Date("2026-11-28T13:30:00Z"), "Europe/Madrid")).toBe("afternoon");
    expect(dayPart(new Date("2026-11-28T21:00:00Z"), "Europe/Madrid")).toBe("evening");
    expect(dayPart(new Date("2026-11-28T03:00:00Z"), "Europe/Madrid")).toBe("evening");
  });
});

describe("initials / firstName", () => {
  it("builds initials from the name or the email", () => {
    expect(initials("Roberto Gabriel Fanjul", null)).toBe("RG");
    expect(initials("", "ana@example.com")).toBe("A");
    expect(initials(null, null)).toBe("?");
  });

  it("extracts the first name", () => {
    expect(firstName("  Roberto Gabriel ")).toBe("Roberto");
    expect(firstName(null)).toBe("");
  });
});

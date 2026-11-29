import { describe, expect, it } from "vitest";
import { backupDate, backupName, isoWeekStart, selectExpired } from "./rotation";

const days = (n: number, from = "2026-11-29") =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i);
    return backupName(d.toISOString().slice(0, 10));
  });

describe("backup rotation", () => {
  it("names and parses backups", () => {
    expect(backupName("2026-11-29")).toBe("opennotetaker-2026-11-29.dump.enc");
    expect(backupDate("opennotetaker-2026-11-29.dump.enc")).toBe("2026-11-29");
    expect(backupDate("notes.txt")).toBeNull();
    expect(isoWeekStart("2026-11-29")).toBe("2026-11-23"); // Sunday → Monday
    expect(isoWeekStart("2026-11-23")).toBe("2026-11-23");
  });

  it("keeps nothing extra while there are few backups", () => {
    expect(selectExpired(days(10))).toEqual([]);
  });

  it("keeps 14 daily + the newest of each of the last 8 weeks", () => {
    const all = days(120);
    const expired = new Set(selectExpired(all));
    const kept = all.filter((n) => !expired.has(n));
    expect(kept.slice(0, 14)).toEqual(all.slice(0, 14));
    const weeks = new Set(kept.map((n) => isoWeekStart(backupDate(n) as string)));
    expect(weeks.size).toBe(8);
    expect(kept.length).toBeLessThanOrEqual(14 + 8);
    expect(kept).not.toContain(all.at(-1));
  });

  it("never selects files that aren't ours", () => {
    expect(selectExpired([...days(40), "manual.dump", "readme.txt"])).not.toContain("manual.dump");
  });
});

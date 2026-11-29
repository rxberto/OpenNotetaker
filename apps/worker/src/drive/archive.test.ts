import { describe, expect, it } from "vitest";
import { archiveFolderName, localDate } from "./archive";

describe("Drive archive naming", () => {
  it("dates folders in the user's time zone", () => {
    const lateNight = new Date("2026-11-28T23:30:00Z");
    expect(localDate(lateNight, "Europe/Madrid")).toBe("2026-11-29");
    expect(localDate(lateNight, "America/New_York")).toBe("2026-11-28");
    expect(archiveFolderName("2026-11-29", "Reunión con Acme")).toBe(
      "2026-11-29 – Reunión con Acme",
    );
  });
});

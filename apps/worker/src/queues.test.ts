import { describe, expect, it } from "vitest";
import { nextQuotaReset, singletonKeyFor } from "./queues";

describe("singletonKeyFor", () => {
  it("builds recordingId:step", () => {
    expect(singletonKeyFor("rec_1", "transcribe")).toBe("rec_1:transcribe");
  });
});

describe("nextQuotaReset", () => {
  it("returns the first day of next month, also across years", () => {
    expect(nextQuotaReset(new Date("2026-11-28T10:00:00Z")).toISOString()).toBe(
      "2026-12-01T00:05:00.000Z",
    );
    expect(nextQuotaReset(new Date("2026-12-31T23:00:00Z")).toISOString()).toBe(
      "2027-01-01T00:05:00.000Z",
    );
  });
});

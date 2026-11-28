import { describe, expect, it } from "vitest";
import {
  assertTransition,
  canTransition,
  InvalidTransitionError,
  nextStatus,
  RECORDING_STATUSES,
} from "./recording-status";

describe("recording status machine", () => {
  it("follows the happy path to done", () => {
    const path = ["discovered"];
    let s = nextStatus("discovered");
    while (s) {
      path.push(s);
      s = nextStatus(s);
    }
    expect(path).toEqual([
      "discovered",
      "downloading",
      "stored",
      "transcribing",
      "transcribed",
      "analyzing",
      "done",
    ]);
  });

  it("lets every active step fail or be quota-blocked", () => {
    for (const s of RECORDING_STATUSES) {
      if (s === "done" || s === "failed" || s === "quota_blocked") continue;
      expect(canTransition(s, "failed")).toBe(true);
      expect(canTransition(s, "quota_blocked")).toBe(true);
    }
  });

  it("allows retrying from failed and quota_blocked", () => {
    expect(canTransition("failed", "transcribing")).toBe(true);
    expect(canTransition("quota_blocked", "analyzing")).toBe(true);
    expect(canTransition("failed", "done")).toBe(false);
  });

  it("rejects skipping steps", () => {
    expect(canTransition("discovered", "done")).toBe(false);
    expect(() => assertTransition("stored", "analyzing")).toThrow(InvalidTransitionError);
  });

  it("has no next status for off-path states", () => {
    expect(nextStatus("done")).toBeNull();
    expect(nextStatus("failed")).toBeNull();
  });
});

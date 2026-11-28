import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: vi.fn() }));

const { isRecentAuth, STEP_UP_WINDOW_MS } = await import("./admin");

describe("isRecentAuth", () => {
  const now = 1_800_000_000_000;
  it("accepts a sign-in within the window", () => {
    expect(isRecentAuth(now - 60_000, now)).toBe(true);
  });
  it("rejects old, missing or future-dated sign-ins", () => {
    expect(isRecentAuth(now - STEP_UP_WINDOW_MS - 1, now)).toBe(false);
    expect(isRecentAuth(undefined, now)).toBe(false);
    expect(isRecentAuth(now + 10 * 60_000, now)).toBe(false);
  });
});

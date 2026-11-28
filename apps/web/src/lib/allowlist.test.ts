import { describe, expect, it } from "vitest";
import { isEmailAllowed } from "./allowlist";

describe("isEmailAllowed", () => {
  const allowed = ["ana@example.com"];

  it("accepts listed emails regardless of case and spaces", () => {
    expect(isEmailAllowed(" Ana@Example.com ", allowed)).toBe(true);
  });

  it("rejects unlisted, empty or missing emails", () => {
    expect(isEmailAllowed("eve@example.com", allowed)).toBe(false);
    expect(isEmailAllowed("", allowed)).toBe(false);
    expect(isEmailAllowed(undefined, allowed)).toBe(false);
  });
});

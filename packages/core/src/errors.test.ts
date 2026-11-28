import { describe, expect, it } from "vitest";
import { classifyHttpStatus } from "./errors";

describe("classifyHttpStatus", () => {
  it.each([
    [402, "quota"],
    [429, "retryable"],
    [408, "retryable"],
    [500, "retryable"],
    [503, "retryable"],
    [400, "fatal"],
    [415, "fatal"],
  ] as const)("%i → %s", (status, kind) => {
    expect(classifyHttpStatus(status)).toBe(kind);
  });
});

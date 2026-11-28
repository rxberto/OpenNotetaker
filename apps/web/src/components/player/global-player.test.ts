import { describe, expect, it } from "vitest";
import { resumePosition } from "./global-player";

describe("resumePosition", () => {
  it("resumes where you left off", () => {
    expect(resumePosition("754", 3128)).toBe(754);
  });
  it("starts over when barely started, finished or nothing saved", () => {
    expect(resumePosition("4", 3128)).toBe(0);
    expect(resumePosition("3125", 3128)).toBe(0);
    expect(resumePosition(null, 3128)).toBe(0);
    expect(resumePosition("garbage", 3128)).toBe(0);
  });
});

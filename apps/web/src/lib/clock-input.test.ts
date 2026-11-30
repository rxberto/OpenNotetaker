import { describe, expect, it } from "vitest";
import { parseClock } from "./clock-input";

describe("parseClock", () => {
  it("reads mm:ss, h:mm:ss and plain seconds", () => {
    expect(parseClock("12:05")).toBe(725);
    expect(parseClock("1:02:03")).toBe(3723);
    expect(parseClock(" 75 ")).toBe(75);
  });
  it("rejects anything else", () => {
    expect(parseClock("12:75")).toBeNull();
    expect(parseClock("abc")).toBeNull();
    expect(parseClock("")).toBeNull();
    expect(parseClock("1:2:3:4")).toBeNull();
  });
});

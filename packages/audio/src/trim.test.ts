import { describe, expect, it } from "vitest";
import { cutSegments, validSpan } from "./trim";

const seg = (start: number, end: number, text: string) => ({ start, end, speaker: "S1", text });

describe("cutSegments", () => {
  const segments = [seg(0, 10, "a"), seg(10, 20, "b"), seg(20, 30, "c"), seg(30, 40, "d")];

  it("drops what overlaps the stretch and moves the rest back", () => {
    const { kept, removed } = cutSegments(segments, 12, 25);
    expect(removed).toBe(2);
    expect(kept).toEqual([seg(0, 10, "a"), seg(17, 27, "d")]);
  });

  it("a stretch between segments removes nothing but still shifts", () => {
    const { kept, removed } = cutSegments([seg(0, 10, "a"), seg(20, 30, "b")], 10, 20);
    expect(removed).toBe(0);
    expect(kept).toEqual([seg(0, 10, "a"), seg(10, 20, "b")]);
  });

  it("the beginning or the end of the recording", () => {
    expect(cutSegments(segments, 0, 10).kept[0]).toEqual(seg(0, 10, "b"));
    expect(cutSegments(segments, 35, 40).kept.map((s) => s.text)).toEqual(["a", "b", "c"]);
  });
});

describe("validSpan", () => {
  it("at least a second, inside the audio, never all of it", () => {
    expect(validSpan(10, 20, 100)).toBe(true);
    expect(validSpan(10, 10.5, 100)).toBe(false);
    expect(validSpan(-1, 20, 100)).toBe(false);
    expect(validSpan(10, 200, 100)).toBe(false);
    expect(validSpan(0, 100, 100)).toBe(false);
  });
});

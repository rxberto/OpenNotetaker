import { describe, expect, it } from "vitest";
import { cutSegments, cutSpans, keptRanges, shiftTime, validSpan, validSpans } from "./trim";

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

describe("several stretches at once (trim start and end)", () => {
  const segments = [seg(0, 10, "a"), seg(10, 20, "b"), seg(20, 30, "c"), seg(30, 40, "d")];

  it("removes each stretch with the original times", () => {
    const { kept } = cutSpans(segments, [
      { start: 0, end: 10 },
      { start: 30, end: 40 },
    ]);
    expect(kept).toEqual([seg(0, 10, "b"), seg(10, 20, "c")]);
  });

  it("keptRanges is what the audio keeps", () => {
    expect(
      keptRanges(
        [
          { start: 30, end: 40 },
          { start: 0, end: 10 },
        ],
        40,
      ),
    ).toEqual([{ start: 10, end: 30 }]);
    expect(keptRanges([{ start: 5, end: 8 }], 40)).toEqual([
      { start: 0, end: 5 },
      { start: 8, end: 40 },
    ]);
  });

  it("validSpans: no overlaps and something must remain", () => {
    expect(
      validSpans(
        [
          { start: 0, end: 10 },
          { start: 30, end: 40 },
        ],
        40,
      ),
    ).toBe(true);
    expect(
      validSpans(
        [
          { start: 0, end: 20 },
          { start: 15, end: 30 },
        ],
        40,
      ),
    ).toBe(false);
    expect(
      validSpans(
        [
          { start: 0, end: 20 },
          { start: 20, end: 40 },
        ],
        40,
      ),
    ).toBe(false);
    expect(validSpans([], 40)).toBe(false);
  });
});

describe("shiftTime", () => {
  const spans = [
    { start: 10, end: 20 },
    { start: 30, end: 35 },
  ];
  it("moves times back by what was removed before them", () => {
    expect(shiftTime(5, spans)).toBe(5);
    expect(shiftTime(25, spans)).toBe(15);
    expect(shiftTime(40, spans)).toBe(25);
  });
  it("a time inside a removed stretch has no place", () => {
    expect(shiftTime(12, spans)).toBeNull();
  });
});

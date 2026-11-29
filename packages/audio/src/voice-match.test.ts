import { describe, expect, it } from "vitest";
import { matchSelf, pickSpeakerSegments, speechSeconds } from "./voice-match";

const unit = (angle: number) => [Math.cos(angle), Math.sin(angle)];

describe("matchSelf", () => {
  it("names the speaker that is clearly the user", () => {
    // cos 0.3 rad ≈ 0.955 vs cos 1.3 rad ≈ 0.27 (like the real-voice test)
    const m = matchSelf(unit(0), [
      { label: "S1", embedding: unit(0.3) },
      { label: "S2", embedding: unit(1.3) },
    ]);
    expect(m?.label).toBe("S1");
  });

  it("names nobody when no speaker is similar enough", () => {
    expect(matchSelf(unit(0), [{ label: "S1", embedding: unit(1.1) }])).toBeNull();
  });

  it("names nobody when two speakers are too close to tell apart", () => {
    expect(
      matchSelf(unit(0), [
        { label: "S1", embedding: unit(0.2) },
        { label: "S2", embedding: unit(0.35) },
      ]),
    ).toBeNull();
  });
});

describe("speaker audio selection", () => {
  const segs = [
    { start: 0, end: 12, speaker: "S1" },
    { start: 12, end: 12.5, speaker: "S1" },
    { start: 13, end: 40, speaker: "S2" },
    { start: 40, end: 60, speaker: "S1" },
  ];
  it("takes the longest segments of that speaker, up to the cap, in time order", () => {
    expect(pickSpeakerSegments(segs, "S1", 25).map((s) => s.start)).toEqual([0, 40]);
  });
  it("counts each speaker's speech", () => {
    expect(speechSeconds(segs, "S1")).toBe(32.5);
  });
});

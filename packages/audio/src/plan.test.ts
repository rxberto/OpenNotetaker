import { describe, expect, it } from "vitest";
import { mergeChunkSegments, planChunks, speakerStats } from "./plan";

describe("planChunks", () => {
  it("keeps short audio in one chunk", () => {
    expect(planChunks(600, 1200)).toEqual([{ index: 0, start: 0, duration: 600 }]);
  });

  it("splits long audio into overlapping chunks that cover everything", () => {
    const chunks = planChunks(3125, 1200, 5);
    expect(chunks.map((c) => c.start)).toEqual([0, 1195, 2390]);
    expect(chunks.at(-1)).toEqual({ index: 2, start: 2390, duration: 735 });
    for (const c of chunks) expect(c.duration).toBeLessThanOrEqual(1200);
  });
});

describe("mergeChunkSegments", () => {
  it("shifts timestamps, drops overlap duplicates and suffixes later-chunk speakers", () => {
    const chunks = planChunks(2000, 1200, 5);
    const merged = mergeChunkSegments(chunks, [
      [
        { start: 0, end: 4, speaker: "S1", text: "a" },
        { start: 1196, end: 1199, speaker: "S2", text: "b" },
      ],
      [
        { start: 1, end: 4, speaker: "S1", text: "b (duplicate)" },
        { start: 10, end: 12, speaker: "S1", text: "c" },
      ],
    ]);
    expect(merged.map((s) => s.text)).toEqual(["a", "b", "c"]);
    expect(merged[2]).toMatchObject({ start: 1205, end: 1207, speaker: "S1-2" });
  });
});

describe("speakerStats", () => {
  it("computes talk time, share and turns", () => {
    const stats = speakerStats(
      [
        { start: 0, end: 30, speaker: "S1", text: "" },
        { start: 30, end: 40, speaker: "S2", text: "" },
        { start: 40, end: 60, speaker: "S1", text: "" },
      ],
      60,
    );
    expect(stats.turns).toBe(3);
    expect(stats.speakers[0]).toEqual({ speaker: "S1", talkS: 50, share: 0.833, turns: 2 });
    expect(stats.speakers[1]?.share).toBe(0.167);
  });
});

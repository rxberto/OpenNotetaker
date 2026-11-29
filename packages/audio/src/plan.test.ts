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
  it("shifts timestamps, drops overlap duplicates and keeps the speaker across chunks", () => {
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
    // Chunk 2's "S1" is the same voice as chunk 1's "S2" (same audio in the overlap).
    expect(merged[2]).toMatchObject({ start: 1205, end: 1207, speaker: "S2" });
  });

  it("matches swapped labels in a 60 s overlap and cuts it at the midpoint", () => {
    // 1 h of audio, 20 min chunks, 60 s overlap → chunk 2 starts at 1140 s; overlap 1140–1200.
    const chunks = planChunks(3600, 1200, 60);
    expect(chunks[1]?.start).toBe(1140);
    const merged = mergeChunkSegments(chunks, [
      [
        { start: 1100, end: 1150, speaker: "S1", text: "ana antes" },
        { start: 1150, end: 1185, speaker: "S2", text: "luis en el solape" },
        { start: 1185, end: 1199, speaker: "S1", text: "ana en el solape" },
      ],
      [
        // Same audio, labels swapped by the provider in this chunk.
        { start: 0, end: 10, speaker: "S2", text: "ana antes (dup)" },
        { start: 10, end: 45, speaker: "S1", text: "luis en el solape (dup)" },
        { start: 45, end: 59, speaker: "S2", text: "ana en el solape (dup)" },
        { start: 80, end: 95, speaker: "S1", text: "luis después" },
        { start: 100, end: 110, speaker: "S2", text: "ana después" },
      ],
      [],
    ]);
    const after = merged.filter((s) => s.text.endsWith("después"));
    expect(after.map((s) => s.speaker)).toEqual(["S2", "S1"]); // luis = S2, ana = S1
    // Midpoint 1170: chunk 1 keeps what starts before it, chunk 2 what starts after.
    expect(merged.filter((s) => s.text.includes("(dup)")).map((s) => s.text)).toEqual([
      "ana en el solape (dup)",
    ]);
    expect(merged.map((s) => s.text)).not.toContain("ana en el solape");
  });

  it("gives a suffix to someone who is silent in the overlap", () => {
    const chunks = planChunks(2500, 1200, 60);
    const merged = mergeChunkSegments(chunks, [
      [{ start: 1150, end: 1195, speaker: "S1", text: "x" }],
      [
        { start: 0, end: 50, speaker: "S1", text: "x (dup)" },
        { start: 300, end: 320, speaker: "S2", text: "nueva voz" },
      ],
    ]);
    expect(merged.find((s) => s.text === "nueva voz")?.speaker).toBe("S2-2");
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

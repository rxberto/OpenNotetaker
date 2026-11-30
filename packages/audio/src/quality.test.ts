import { describe, expect, it } from "vitest";
import { parseSilence } from "./ffmpeg";
import { transcriptDefects, wordCount } from "./quality";

const seg = (start: number, end: number, text: string, speaker = "S1") => ({
  start,
  end,
  speaker,
  text,
});
const chatter = (until: number) =>
  Array.from({ length: Math.floor(until / 10) }, (_, i) =>
    seg(i * 10, i * 10 + 9, `frase número ${i} con unas cuantas palabras más para contar bien`),
  );

describe("transcriptDefects", () => {
  it("accepts a normal transcript", () => {
    expect(transcriptDefects(chatter(600), 600)).toEqual([]);
  });

  it("flags a transcript that stops long before the audio ends", () => {
    expect(transcriptDefects(chatter(300), 600)).toEqual(["truncated"]);
  });

  it("flags the same line repeated 5 times in a row", () => {
    const loop = [
      ...chatter(590),
      ...Array.from({ length: 5 }, (_, i) => seg(590 + i, 591 + i, "Gracias.")),
    ];
    expect(transcriptDefects(loop, 600)).toContain("looping");
  });

  it("flags almost no words for minutes of audio", () => {
    expect(transcriptDefects([seg(0, 5, "hola"), seg(590, 599, "adiós")], 600)).toEqual(["sparse"]);
  });

  it("never flags short audio for coverage or density", () => {
    expect(transcriptDefects([seg(0, 2, "hola")], 90)).toEqual([]);
  });

  it("counts words", () => {
    expect(wordCount([seg(0, 1, "uno dos"), seg(1, 2, " tres ")])).toBe(3);
  });
});

describe("silence-aware defects", () => {
  it("a recorder left running in silence after the meeting is not truncated", () => {
    // 10 min of talk, then 50 min of silence.
    const speech = { speechS: 600, lastSpeechEndS: 600 };
    expect(transcriptDefects(chatter(600), 3600, speech)).toEqual([]);
    expect(transcriptDefects(chatter(600), 3600)).toEqual(["truncated", "sparse"]);
  });

  it("a silent recording has no defects", () => {
    expect(transcriptDefects([], 1800, { speechS: 20, lastSpeechEndS: 30 })).toEqual([]);
  });

  it("still flags a transcript that stops while people keep talking", () => {
    const speech = { speechS: 3500, lastSpeechEndS: 3590 };
    expect(transcriptDefects(chatter(1200), 3600, speech)).toContain("truncated");
  });
});

describe("parseSilence", () => {
  it("sums silences and finds the trailing one", () => {
    const stderr = [
      "[silencedetect @ 0x1] silence_start: 100",
      "[silencedetect @ 0x1] silence_end: 130 | silence_duration: 30",
      "[silencedetect @ 0x1] silence_start: 600.5",
    ].join("\n");
    expect(parseSilence(stderr, 3600)).toEqual({
      speechS: 3600 - 30 - 2999.5,
      lastSpeechEndS: 600.5,
    });
  });

  it("silence closed exactly at the end of the file is trailing too", () => {
    const stderr = "silence_start: 50\nsilence_end: 120 | silence_duration: 70";
    expect(parseSilence(stderr, 120)).toEqual({ speechS: 50, lastSpeechEndS: 50 });
  });

  it("no silence: all speech", () => {
    expect(parseSilence("", 300)).toEqual({ speechS: 300, lastSpeechEndS: 300 });
  });
});

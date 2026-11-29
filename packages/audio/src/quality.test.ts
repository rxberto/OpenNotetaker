import { describe, expect, it } from "vitest";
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

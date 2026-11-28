import { describe, expect, it } from "vitest";
import { conversationDynamics } from "./dynamics";

const seg = (speaker: string, start: number, end: number, text: string) => ({
  speaker,
  start,
  end,
  text,
});

describe("conversationDynamics", () => {
  const d = conversationDynamics([
    seg("S1", 0, 10, "Bueno, eh, os cuento cómo va el proyecto, o sea, bastante bien."),
    seg("S2", 9, 12, "¿Y el plazo?"), // starts 1 s before S1 ends → interruption
    seg("S1", 12.5, 20, "Pues el plazo es el 15 de enero."),
    seg("S2", 25, 28, "Vale, perfecto."), // 5 s silence before
  ]);
  const s1 = d.speakers.find((s) => s.speaker === "S1");
  const s2 = d.speakers.find((s) => s.speaker === "S2");

  it("counts interruptions and overlaps", () => {
    expect(d.overlaps).toBe(1);
    expect(s2?.interruptionsMade).toBe(1);
    expect(s1?.interruptionsReceived).toBe(1);
  });

  it("measures silences and response times", () => {
    expect(d.longSilences).toBe(1);
    expect(d.longestSilenceS).toBe(5);
    expect(s1?.medianResponseS).toBe(0.5);
    expect(s2?.medianResponseS).toBe(5);
  });

  it("counts questions, words, pace and fillers", () => {
    expect(s2?.questions).toBe(1);
    expect(s1?.words).toBe(20); // 12 + 8
    expect(s1?.wpm).toBe(Math.round(20 / (17.5 / 60)));
    expect(s1?.fillers).toBe(4); // bueno, eh, o sea, pues
    expect(s2?.topFillers.map((f) => f.word)).toContain("vale");
  });

  it("ignores long gaps when measuring response time", () => {
    const x = conversationDynamics([seg("S1", 0, 5, "Hola"), seg("S2", 300, 305, "Ya estoy")]);
    expect(x.speakers.find((s) => s.speaker === "S2")?.medianResponseS).toBeNull();
  });

  it("finds the longest monologue", () => {
    expect(s1?.longestMonologueS).toBe(10);
  });

  it("does not count filler substrings inside words", () => {
    const x = conversationDynamics([seg("S1", 0, 5, "Este estudio es pesado")], "es");
    expect(x.speakers[0]?.fillers).toBe(1); // only the standalone "Este"
  });
});

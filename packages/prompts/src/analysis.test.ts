import { describe, expect, it } from "vitest";
import { sampleAnalysis } from "./fixtures";
import {
  AnalysisV1,
  analysisSystemPrompt,
  analysisUserMessage,
  formatTimestamp,
  formatTranscript,
} from "./index";

describe("formatTimestamp", () => {
  it.each([
    [0, "00:00"],
    [65.9, "01:05"],
    [3725, "1:02:05"],
  ])("%d → %s", (s, out) => expect(formatTimestamp(s)).toBe(out));
});

describe("analysis prompt", () => {
  it("formats the transcript with [mm:ss Sx] markers", () => {
    expect(
      formatTranscript([
        { start: 3, end: 5, speaker: "S1", text: " Hola " },
        { start: 61, end: 64, speaker: "S2", text: "Buenas" },
      ]),
    ).toBe("[00:03 S1] Hola\n[01:01 S2] Buenas");
  });

  it("puts settings in the system prompt and the recording in the user message", () => {
    const system = analysisSystemPrompt({ analysisLanguage: "es", contextProfile: "Soy Roberto" });
    expect(system).toContain('"es"');
    expect(system).toContain("Soy Roberto");
    const user = analysisUserMessage({
      segments: [{ start: 0, end: 1, speaker: "S1", text: "Hola" }],
      recordedAt: new Date("2026-11-28T09:00:00Z"),
      durationS: 3125,
      timezone: "Europe/Madrid",
      analysisLanguage: "es",
      contextProfile: "",
    });
    expect(user).toContain("52:05");
    expect(user).toContain("[00:00 S1] Hola");
    expect(user).toContain("10:00"); // 09:00Z in Madrid (winter)
  });
});

describe("AnalysisV1", () => {
  it("accepts the sample fixture", () => {
    expect(AnalysisV1.safeParse(sampleAnalysis).success).toBe(true);
  });

  it("rejects out-of-range values", () => {
    const bad = { ...sampleAnalysis, meeting_type: "party" };
    expect(AnalysisV1.safeParse(bad).success).toBe(false);
  });
});

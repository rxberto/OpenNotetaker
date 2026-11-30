import { describe, expect, it } from "vitest";
import { sampleAnalysis } from "./fixtures";
import {
  AnalysisV1,
  AnalysisV2,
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

describe("AnalysisV1 / AnalysisV2", () => {
  it("accepts the sample fixture", () => {
    expect(AnalysisV1.safeParse(sampleAnalysis).success).toBe(true);
    expect(AnalysisV2.safeParse(sampleAnalysis).success).toBe(true);
  });

  it("bounds insight blocks and scores", () => {
    const block = sampleAnalysis.insights[0];
    const tooMany = { ...sampleAnalysis, insights: Array(7).fill(block) };
    expect(AnalysisV2.safeParse(tooMany).success).toBe(false);
    const badScore = {
      ...sampleAnalysis,
      insights: [
        {
          ...block,
          format: "scorecard",
          items: [{ label: "x", text: "y", score: 9, speaker: null, t: null }],
        },
      ],
    };
    expect(AnalysisV2.safeParse(badScore).success).toBe(false);
  });

  it("adapts the system prompt to the user's persona, use cases and glossary", () => {
    const system = analysisSystemPrompt({
      analysisLanguage: "es",
      contextProfile: "Estudio Derecho en la UCM",
      persona: "student",
      useCases: ["clases", "tutorías"],
      glossary: ["Ius Cogens"],
    });
    expect(system).toContain("Es estudiante");
    expect(system).toContain("clases, tutorías");
    expect(system).toContain("Ius Cogens");
    expect(system).toContain("Estudio Derecho");
    expect(
      analysisSystemPrompt({ analysisLanguage: "es", contextProfile: "", persona: "nope" }),
    ).toContain("(vacío)");
  });

  it("asks for adaptive insight blocks in the system prompt", () => {
    const system = analysisSystemPrompt({ analysisLanguage: "es", contextProfile: "" });
    expect(system).toContain("Bloques a medida");
    expect(system).toContain("scorecard");
  });

  it("rejects out-of-range values", () => {
    const bad = { ...sampleAnalysis, meeting_type: "party" };
    expect(AnalysisV1.safeParse(bad).success).toBe(false);
  });
});

describe("analysis prompt: no emotion inference (EU AI Act art. 5)", () => {
  it("limits sentiment to the tone of what was said, never people's emotions", () => {
    const system = analysisSystemPrompt({ analysisLanguage: "es", contextProfile: "" });
    expect(system).toContain("nunca el estado de ánimo de las personas");
    expect(system).toContain("No atribuyas emociones");
  });
});

describe("conversation climate (from what was said, never emotions)", () => {
  it("is part of the analysis schema and the sample validates", () => {
    const parsed = AnalysisV2.parse(sampleAnalysis);
    expect(parsed.climate.phases.length).toBeGreaterThan(1);
    expect(parsed.climate.moments.some((m) => m.kind === "objection")).toBe(true);
  });

  it("tells the model to describe what was said and forbids inferring emotions", () => {
    const system = analysisSystemPrompt({ analysisLanguage: "es", contextProfile: "" });
    expect(system).toContain("SOLO a partir de lo que se dice");
    expect(system).toContain("Prohibido inferir emociones");
  });
});

describe("report (the long read, by theme)", () => {
  it("is part of the analysis schema and the sample validates", () => {
    const parsed = AnalysisV2.parse(sampleAnalysis);
    expect(parsed.report.sections.length).toBeGreaterThan(1);
    expect(parsed.report.sections.every((s) => s.points.length > 0)).toBe(true);
  });

  it("asks for themed sections with labelled, timestamped points and topics as chapters", () => {
    const system = analysisSystemPrompt({ analysisLanguage: "es", contextProfile: "" });
    expect(system).toContain("report (informe)");
    expect(system).toContain("topics: son los capítulos");
  });
});

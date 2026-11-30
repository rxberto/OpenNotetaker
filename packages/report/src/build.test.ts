import { SAMPLE_DURATION_S, sampleAnalysis, sampleSegments } from "@opennotetaker/prompts/fixtures";
import { describe, expect, it } from "vitest";
import {
  buildPdfData,
  type ReportSource,
  recordingMarkdown,
  slugify,
  speakerDirectory,
  withSpeakerNames,
} from "./build";

const source: ReportSource = {
  title: "Reunión con <Acme> **ya**",
  recordedAt: new Date("2026-11-28T23:30:00Z"),
  durationS: SAMPLE_DURATION_S,
  language: "es",
  analysis: sampleAnalysis,
  stats: null,
  segments: sampleSegments,
  tasks: [
    { text: "Enviar propuesta", owner: "Laura", dueDate: "2026-12-05", done: false },
    { text: "Llamar a soporte", owner: null, dueDate: null, done: true },
  ],
};

describe("report builders", () => {
  it("slugifies titles to ASCII file names", () => {
    expect(slugify("Reunión semanal con Acme — Q1")).toBe("reunion-semanal-con-acme-q1");
    expect(slugify("¿¿??")).toBe("");
  });

  it("names speakers from the analysis and shares colours by name", () => {
    const dir = speakerDirectory(["S1", "S2", "S9"], sampleAnalysis);
    expect(dir.get("S9")?.name).toBe("Hablante 9");
    expect(new Set([...dir.values()].map((s) => s.colorIndex)).size).toBe(dir.size);
  });

  it("the user's speaker names win over the AI's suggestions, everywhere", () => {
    const dir = speakerDirectory(["S1", "S2"], sampleAnalysis, 6, "Hablante", { S2: "Marta" });
    expect(dir.get("S2")?.name).toBe("Marta");
    expect(dir.get("S1")?.name).toBe(speakerDirectory(["S1"], sampleAnalysis).get("S1")?.name);
    const md = recordingMarkdown({ ...source, speakerNames: { S2: "Marta" } }, { timeZone: "UTC" });
    expect(md).toContain("Marta");
    const pdf = buildPdfData({ ...source, speakerNames: { S2: "Marta" } }, { timeZone: "UTC" });
    expect(pdf.speakers.S2?.name).toBe("Marta");
  });

  it("gives the chat real names instead of raw labels", () => {
    const segs = [
      { start: 0, end: 1, speaker: "S1", text: "hola" },
      { start: 1, end: 2, speaker: "S2", text: "qué tal" },
    ];
    expect(withSpeakerNames(segs, { S2: "Marta", S1: "  " }).map((s) => s.speaker)).toEqual([
      "S1",
      "Marta",
    ]);
    expect(withSpeakerNames(segs, {})).toBe(segs);
  });

  it("builds the PDF data in the user's time zone", () => {
    const data = buildPdfData(source, { timeZone: "Europe/Madrid", now: source.recordedAt });
    expect(data.dateLabel).toContain("29 nov 2026");
    expect(data.typeLabel).toBe("Reunión");
    expect(data.dynamics).not.toBeNull();
    expect(Object.keys(data.speakers).length).toBeGreaterThan(0);
  });

  it("exports a Markdown note with tasks, deadlines and the transcript, never raw HTML", () => {
    const md = recordingMarkdown(source, { timeZone: "Europe/Madrid" });
    expect(md.startsWith("---\ntitle: ")).toBe(true);
    expect(md).toContain("# Reunión con &lt;Acme&gt; ya");
    expect(md.slice(md.indexOf("# "))).not.toContain("<Acme>"); // body: no raw HTML
    expect(md).toContain("- [ ] Enviar propuesta — Laura · ");
    expect(md).toContain("- [x] Llamar a soporte");
    expect(md).toContain("## Plazos");
    expect(md).toContain("## Transcripción");
    // The full report, by theme, each point with its minute.
    expect(md).toContain("## Piloto — tres semanas antes de ampliar");
    expect(md).toContain("- **Formato:** Piloto de 3 semanas con 2 departamentos. _(08:14)_");
    expect(md).toMatch(/\*\*\[\d\d:\d\d\] [^*]+:\*\* /);
  });
});

describe("report in English", () => {
  it("uses English labels, dates and speaker names", () => {
    const md = recordingMarkdown(
      { ...source, analysis: { ...sampleAnalysis, speaker_map: [] } },
      { timeZone: "Europe/Madrid", locale: "en" },
    );
    expect(md).toContain('type: "Meeting"');
    expect(md).toContain("## Tasks");
    expect(md).toContain("## Transcript");
    expect(md).toMatch(/Speaker \d/);
    expect(md).toContain("Nov 29, 2026");
    const data = buildPdfData(source, { timeZone: "Europe/Madrid", locale: "en" });
    expect(data.typeLabel).toBe("Meeting");
  });
});

import { describe, expect, it } from "vitest";
import { sampleSegments } from "./fixtures";
import { globalChatSystemPrompt, pickExcerpts, queryTerms } from "./global-chat";

describe("queryTerms", () => {
  it("drops stopwords, folds accents and stems long words", () => {
    expect(queryTerms("¿Qué dijeron sobre la integración del ERP?")).toEqual([
      "dijer",
      "integ",
      "erp",
    ]);
  });
});

describe("pickExcerpts", () => {
  it("keeps matching segments plus nearby context, in order", () => {
    const picked = pickExcerpts(sampleSegments, "integración ERP", { windowS: 30 });
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.length).toBeLessThan(sampleSegments.length);
    expect(picked.some((s) => s.text.includes("15 de enero"))).toBe(true);
    const starts = picked.map((s) => s.start);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });

  it("respects the character budget", () => {
    const picked = pickExcerpts(sampleSegments, "piloto", { maxChars: 200 });
    expect(picked.reduce((n, s) => n + s.text.length, 0)).toBeLessThanOrEqual(200);
  });

  it("falls back to the opening when nothing matches", () => {
    const picked = pickExcerpts(sampleSegments, "zzzz", { maxChars: 120 });
    expect(picked[0]).toEqual(sampleSegments[0]);
  });
});

describe("globalChatSystemPrompt", () => {
  it("lists recordings by ref and asks for [R2 12:31] citations", () => {
    const system = globalChatSystemPrompt({
      today: "28 nov 2026",
      index: [
        {
          ref: "R1",
          title: "Reunión con Acme",
          date: "28 nov",
          tldr: "Piloto acordado.",
          openTasks: ["Enviar propuesta"],
        },
      ],
      excerpts: [
        {
          ref: "R1",
          title: "Reunión con Acme",
          date: "28 nov",
          segments: sampleSegments.slice(0, 1),
        },
      ],
    });
    expect(system).toContain("[R1] Reunión con Acme · 28 nov");
    expect(system).toContain("Tareas abiertas: Enviar propuesta");
    expect(system).toContain('<recording ref="R1"');
    expect(system).toContain("[R2 12:31]");
  });
});

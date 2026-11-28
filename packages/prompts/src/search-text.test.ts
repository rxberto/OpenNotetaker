import { describe, expect, it } from "vitest";
import { sampleSegments } from "./fixtures";
import { highlight, matchSegments } from "./search-text";

describe("highlight", () => {
  it("marks whole words, ignoring accents and case", () => {
    expect(highlight("La Integración con el ERP", "integracion erp")).toEqual([
      { text: "La ", hit: false },
      { text: "Integración", hit: true },
      { text: " con el ", hit: false },
      { text: "ERP", hit: true },
    ]);
  });

  it("matches inflected forms through the stem and only at word starts", () => {
    const parts = highlight("integraciones y reintegración", "integración");
    expect(parts.filter((p) => p.hit).map((p) => p.text)).toEqual(["integraciones"]);
  });

  it("returns the text untouched for empty or stopword-only queries", () => {
    expect(highlight("Hola", "¿y?")).toEqual([{ text: "Hola", hit: false }]);
  });
});

describe("matchSegments", () => {
  it("ranks segments by how many terms they contain", () => {
    const hits = matchSegments(sampleSegments, "integración ERP enero");
    expect(hits[0]?.text).toContain("15 de enero");
    expect(hits.length).toBeLessThanOrEqual(3);
    expect(hits.every((h) => h.score > 0)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import {
  parseUserMessage,
  recordingChatSystemPrompt,
  recordingChatUserMessage,
  splitCitations,
} from "./chat-prompt";
import { sampleAnalysis, sampleSegments } from "./fixtures";

describe("recording chat prompt", () => {
  it("grounds the model in this recording and asks for [mm:ss] citations", () => {
    const system = recordingChatSystemPrompt({
      title: "Reunión semanal con Acme",
      recordedAt: "28 nov 2026",
      segments: sampleSegments,
      analysis: sampleAnalysis,
      persona: "sales",
    });
    expect(system).toContain("UNA grabación");
    expect(system).toContain("[mm:ss]");
    expect(system).toContain("[00:02 S1] Buenos días, Laura.");
    expect(system).toContain("Trabaja en ventas");
    expect(system).toContain("Tareas:");
  });

  it("anchors the question to a selected quote", () => {
    expect(recordingChatUserMessage("¿Qué implica?", "antes del 15 de enero")).toBe(
      "Sobre este fragmento de la grabación:\n«antes del 15 de enero»\n\n¿Qué implica?",
    );
    expect(recordingChatUserMessage("  Hola  ", "  ")).toBe("Hola");
  });

  it("parses stored questions back into quote + question", () => {
    expect(parseUserMessage(recordingChatUserMessage("¿Y esto?", "un fragmento"))).toEqual({
      quote: "un fragmento",
      question: "¿Y esto?",
    });
    expect(parseUserMessage("Hola")).toEqual({ quote: null, question: "Hola" });
  });
});

describe("splitCitations", () => {
  it("turns [mm:ss] and [h:mm:ss] into seekable citations", () => {
    expect(splitCitations("Lo dijo Laura [12:31] y luego [1:02:05].")).toEqual([
      { type: "text", text: "Lo dijo Laura " },
      { type: "time", label: "12:31", seconds: 751 },
      { type: "text", text: " y luego " },
      { type: "time", label: "1:02:05", seconds: 3725 },
      { type: "text", text: "." },
    ]);
  });

  it("leaves invalid or non-time brackets as text", () => {
    expect(splitCitations("[12:75] [nota]")).toEqual([{ type: "text", text: "[12:75] [nota]" }]);
  });

  it("parses cross-recording citations [R2] and [R2 12:31]", () => {
    expect(splitCitations("Ver [R2 12:31] y [R10].")).toEqual([
      { type: "text", text: "Ver " },
      { type: "source", ref: "R2", label: "12:31", seconds: 751 },
      { type: "text", text: " y " },
      { type: "source", ref: "R10", label: "", seconds: null },
      { type: "text", text: "." },
    ]);
  });
});

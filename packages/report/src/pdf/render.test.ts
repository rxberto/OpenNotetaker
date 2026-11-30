import { conversationDynamics, speakerStats } from "@opennotetaker/audio";
import { SAMPLE_DURATION_S, sampleAnalysis, sampleSegments } from "@opennotetaker/prompts/fixtures";
import { describe, expect, it } from "vitest";
import { pdfFileName, renderRecordingPdf } from "./render";

const labels = {
  infographic: "Infografía",
  visualStatus: {
    agreed: "Acordado",
    done: "Hecho",
    in_progress: "En marcha",
    pending: "Pendiente",
    postponed: "Aplazado",
    undecided: "Sin decidir",
    blocked: "Bloqueado",
  },
  generatedWith: "Generado con OpenNotetaker",
  tldr: "En 30 segundos",
  keyPoints: "Puntos clave",
  decisions: "Decisiones",
  tasks: "Tareas",
  deadlines: "Plazos",
  commitments: "Compromisos",
  openQuestions: "Preguntas abiertas",
  forYou: "Para ti",
  talkTime: "Tiempo de habla",
  topics: "Temas",
  transcript: "Transcripción",
  dynamics: "Cómo se habló",
  dynamicsPace: "Ritmo",
  dynamicsResponse: "Responde en",
  dynamicsInterruptions: "Interrumpe / recibe",
  dynamicsMonologue: "Más larga",
  dynamicsQuestions: "Preguntas",
  dynamicsFillers: "Muletillas",
  dynamicsNote: "Métricas objetivas.",
  executive: "Informe ejecutivo",
  report: "Informe completo",
  outcomes: "Resultados",
  risks: "Riesgos",
  recommendation: "Recomendación",
  badgeEssential: "Lo esencial",
  badgeAgreed: "Acordado",
  badgeNextSteps: "Próximos pasos",
  badgeWatch: "A vigilar",
  badgeAnalytics: "Analítica",
  fmtDraft: "Borrador listo",
  fmtChecklist: "Checklist",
  fmtKeyValues: "Datos clave",
  fmtScorecard: "Valoración",
  fmtQuotes: "Citas",
  fmtQa: "Preguntas",
  fmtTimeline: "Cronología",
  fmtBullets: "Notas",
  noDate: "Sin fecha",
  unassigned: "Sin asignar",
  done: "Hecha",
};

describe("renderRecordingPdf", () => {
  it("renders a branded PDF of the whole conversation", async () => {
    const pdf = await renderRecordingPdf(
      {
        title: sampleAnalysis.title,
        typeLabel: "Reunión",
        dateLabel: "28 nov 2026, 10:02",
        durationLabel: "52 min",
        generatedAt: "28 nov 2026",
        analysis: sampleAnalysis,
        stats: speakerStats(sampleSegments, SAMPLE_DURATION_S),
        dynamics: conversationDynamics(sampleSegments),
        segments: sampleSegments,
        speakers: {
          S1: { name: "Yo", colorIndex: 0 },
          S2: { name: "Laura", colorIndex: 1 },
          S3: { name: "Marcos", colorIndex: 2 },
        },
        tasks: sampleAnalysis.action_items.map((a, i) => ({
          text: a.text,
          owner: a.owner,
          dueDate: a.due,
          done: i === 0,
        })),
      },
      labels,
    );
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(20_000);
  }, 30_000);

  it("builds a safe, dated file name", () => {
    expect(pdfFileName("Reunión semanal con Acme / Q4!", new Date("2026-11-28T10:00:00Z"))).toBe(
      "2026-11-28-reunion-semanal-con-acme-q4.pdf",
    );
    expect(pdfFileName("¿?", new Date("2026-11-28T10:00:00Z"))).toBe("2026-11-28-grabacion.pdf");
  });
});

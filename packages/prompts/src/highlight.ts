import { z } from "zod";

/**
 * "Highlight": the user taps a moment while listening and the model finds where the idea that
 * led to it started (looking BACK, since you only know something mattered once it's said),
 * where it ends, and sums it up. One small LLM call over a few minutes of transcript.
 */
export const HIGHLIGHT_PROMPT_VERSION = "highlight.v1";
/** How far back the model may look from the tapped moment, and how far ahead. */
export const HIGHLIGHT_LOOKBACK_S = 240;
export const HIGHLIGHT_LOOKAHEAD_S = 20;

export const Highlight = z.object({
  start: z.number().min(0),
  end: z.number().min(0),
  /** ≤ 60 characters. */
  title: z.string(),
  /** 1–2 sentences, with **emphasis** on the key data. */
  summary: z.string(),
});
export type Highlight = z.infer<typeof Highlight>;

interface Seg {
  start: number;
  end: number;
  speaker: string;
  text: string;
}

/** The transcript around the tapped moment, as "[mm:ss Sx] text" lines (pure). */
export function highlightWindow(segments: Seg[], t: number): Seg[] {
  const from = t - HIGHLIGHT_LOOKBACK_S;
  const to = t + HIGHLIGHT_LOOKAHEAD_S;
  return segments.filter((s) => s.end >= from && s.start <= to);
}

const clock = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function highlightMessages(opts: {
  segments: Seg[];
  t: number;
  language: string;
  speakerNames: Record<string, string>;
}) {
  const lines = highlightWindow(opts.segments, opts.t)
    .map((s) => `[${clock(s.start)} ${opts.speakerNames[s.speaker] ?? s.speaker}] ${s.text}`)
    .join("\n");
  const system = `Eres un asistente que marca fragmentos importantes de una grabación.
El usuario ha pulsado "Destacar" en el segundo ${Math.round(opts.t)} (${clock(opts.t)}) mientras
escuchaba. Lo importante suele empezar ANTES de ese momento: busca hacia atrás dónde arranca la
idea, pregunta o tema que lleva hasta ahí (nunca más de ${HIGHLIGHT_LOOKBACK_S / 60} minutos
antes) y dónde termina (al acabar esa frase o respuesta, como mucho ${HIGHLIGHT_LOOKAHEAD_S} s
después del momento marcado).
Devuelve EXCLUSIVAMENTE el objeto del esquema:
- start y end en segundos desde el inicio de la grabación (start ≤ ${Math.round(opts.t)} ≤ end).
- title: de qué va el fragmento, ≤ 60 caracteres.
- summary: 1–2 frases con lo que se dijo y quién, fiel a la transcripción; envuelve en
  **dobles asteriscos** los 1–2 datos clave (importes, fechas, la decisión).
- Escribe en el idioma con código "${opts.language}". No inventes nada.`;
  return [
    { role: "system" as const, content: system },
    { role: "user" as const, content: `Transcripción alrededor del momento marcado:\n${lines}` },
  ];
}

/** Keeps what the model returned inside the window and around the tapped moment. */
export function clampHighlight(h: Highlight, t: number, durationS: number): Highlight {
  const start = Math.min(t, Math.max(0, t - HIGHLIGHT_LOOKBACK_S, h.start));
  const end = Math.max(
    t,
    Math.min(durationS || t + HIGHLIGHT_LOOKAHEAD_S, t + HIGHLIGHT_LOOKAHEAD_S, h.end),
  );
  return {
    start,
    end,
    title: h.title.trim().slice(0, 80),
    summary: h.summary.trim().slice(0, 600),
  };
}

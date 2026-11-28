import { formatTranscript, type TranscriptSegment } from "./analysis-prompt";
import type { StoredAnalysis } from "./analysis-v2";
import { userContextBlock } from "./personas";

export const CHAT_RECORDING_PROMPT_VERSION = "chat.recording.v1";

export interface RecordingChatContext {
  title: string;
  recordedAt: string;
  segments: TranscriptSegment[];
  analysis: StoredAnalysis | null;
  persona?: string | null;
  useCases?: string[];
  contextProfile?: string;
  glossary?: string[];
}

/**
 * System prompt for chatting with ONE recording (docs/PROMPTS.md → chat.recording.v1).
 * It is stable for the whole conversation, so it is cached by the provider.
 */
export function recordingChatSystemPrompt(ctx: RecordingChatContext): string {
  const summary = ctx.analysis
    ? [
        `Resumen: ${ctx.analysis.summary.tldr}`,
        ...ctx.analysis.summary.bullets.map((b) => `- ${b}`),
        ...(ctx.analysis.decisions.length
          ? ["Decisiones:", ...ctx.analysis.decisions.map((d) => `- ${d.text}`)]
          : []),
        ...(ctx.analysis.action_items.length
          ? [
              "Tareas:",
              ...ctx.analysis.action_items.map(
                (a) =>
                  `- ${a.text}${a.owner ? ` (${a.owner})` : ""}${a.due_text ? ` · ${a.due_text}` : ""}`,
              ),
            ]
          : []),
      ].join("\n")
    : "(sin análisis)";
  return `Respondes preguntas sobre UNA grabación. Usa solo la transcripción y el análisis
proporcionados; si la respuesta no está en la grabación, dilo claramente.
- Cita el minuto en formato [mm:ss] cuando afirmes algo concreto (p. ej. "lo dijo Laura [12:31]").
- Responde en el idioma de la pregunta, de forma breve y directa. Puedes usar **negrita** para
  el dato clave y listas con "- " si ayudan; nada de HTML ni tablas.
- Si te piden un texto (email, mensaje, acta), escríbelo listo para copiar.
- No inventes nombres, cifras ni fechas.

Sobre quien pregunta (para entender sus términos; no lo menciones):
<context>
${userContextBlock(ctx)}
</context>

Grabación: ${ctx.title} · ${ctx.recordedAt}
<analysis>
${summary}
</analysis>
<transcript>
${formatTranscript(ctx.segments)}
</transcript>`;
}

/** User turn, optionally anchored to a selected fragment ("Preguntar sobre esto"). */
export function recordingChatUserMessage(question: string, quote?: string | null): string {
  const q = question.trim();
  if (!quote?.trim()) return q;
  return `Sobre este fragmento de la grabación:\n«${quote.trim().slice(0, 1500)}»\n\n${q}`;
}

export type AnswerPart =
  | { type: "text"; text: string }
  | { type: "time"; label: string; seconds: number }
  | { type: "source"; ref: string; label: string; seconds: number | null };

/**
 * Splits assistant text into plain runs and citations: [mm:ss] / [h:mm:ss] (same recording)
 * and [R2] / [R2 12:31] (another recording, global chat).
 */
export function splitCitations(text: string): AnswerPart[] {
  const out: AnswerPart[] = [];
  const re = /\[(?:(R\d{1,2})(?:[ ,·]+)?)?(?:(?:(\d{1,2}):)?(\d{1,2}):(\d{2}))?\]/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const [raw, ref, h, min, sec] = m;
    const i = m.index ?? 0;
    const hasTime = min != null && sec != null;
    if (!ref && !hasTime) continue; // "[]" or similar: leave as text
    if (i > last) out.push({ type: "text", text: text.slice(last, i) });
    last = i + raw.length;
    const seconds =
      hasTime && Number(sec) < 60 ? Number(h ?? 0) * 3600 + Number(min) * 60 + Number(sec) : null;
    if (hasTime && seconds == null) {
      out.push({ type: "text", text: raw });
      continue;
    }
    const timeLabel = hasTime ? raw.slice(1, -1).replace(/^R\d{1,2}[ ,·]*/, "") : "";
    if (ref) out.push({ type: "source", ref, label: timeLabel, seconds });
    else out.push({ type: "time", label: timeLabel, seconds: seconds ?? 0 });
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  // Merge adjacent text runs (from skipped brackets) for a clean render.
  return out.reduce<AnswerPart[]>((acc, p) => {
    const prev = acc.at(-1);
    if (p.type === "text" && prev?.type === "text") prev.text += p.text;
    else acc.push(p);
    return acc;
  }, []);
}

/** Inverse of recordingChatUserMessage, to show stored questions with their quote. */
export function parseUserMessage(content: string): { quote: string | null; question: string } {
  const m = content.match(/^Sobre este fragmento de la grabación:\n«([\s\S]*?)»\n\n([\s\S]*)$/);
  return m ? { quote: m[1] ?? null, question: m[2] ?? "" } : { quote: null, question: content };
}

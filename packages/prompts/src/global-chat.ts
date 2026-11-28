import { formatTranscript, type TranscriptSegment } from "./analysis-prompt";
import { userContextBlock } from "./personas";

export const CHAT_GLOBAL_PROMPT_VERSION = "chat.global.v1";

const STOPWORDS = new Set(
  "a al algo como con cual cuando de del donde el ella ellos en entre era es esa ese eso esta este esto fue ha han hay la las le les lo los mas me mi mis muy nos o para pero por que se si sin sobre su sus te tu tus un una uno unos y ya yo qué cuál cómo dónde cuándo quién the and of to in is it on for what".split(
    " ",
  ),
);

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

/** Meaningful query terms, folded and cut to a crude stem (5 chars) to match plurals/verb forms. */
export function queryTerms(query: string): string[] {
  const words = fold(query).match(/[\p{L}\p{N}]+/gu) ?? [];
  const terms = words
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
    .map((w) => (w.length > 6 ? w.slice(0, 5) : w));
  return [...new Set(terms)];
}

/**
 * Picks the parts of a transcript that matter for a question: every segment that mentions a
 * term, plus ±windowS seconds of context, merged and capped at maxChars. Falls back to the
 * opening of the conversation when nothing matches (the recording was ranked by its summary).
 */
export function pickExcerpts(
  segments: TranscriptSegment[],
  query: string,
  { windowS = 120, maxChars = 6000 }: { windowS?: number; maxChars?: number } = {},
): TranscriptSegment[] {
  const terms = queryTerms(query);
  const hits = segments
    .map((s, i) => ({ i, score: terms.filter((t) => fold(s.text).includes(t)).length }))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i);
  const keep = new Set<number>();
  let chars = 0;
  const add = (i: number) => {
    const seg = segments[i];
    if (!seg || keep.has(i) || chars + seg.text.length > maxChars) return false;
    keep.add(i);
    chars += seg.text.length + 12;
    return true;
  };
  if (hits.length === 0) {
    for (let i = 0; i < segments.length && add(i); i++);
  } else {
    for (const { i } of hits) {
      const hit = segments[i];
      if (!hit) continue;
      add(i);
      segments.forEach((s, j) => {
        if (s.end >= hit.start - windowS && s.start <= hit.end + windowS) add(j);
      });
    }
  }
  return [...keep].sort((a, b) => a - b).flatMap((i) => (segments[i] ? [segments[i]] : []));
}

export interface GlobalIndexEntry {
  ref: string;
  title: string;
  date: string;
  tldr: string | null;
  openTasks: string[];
}

export interface GlobalExcerpt {
  ref: string;
  title: string;
  date: string;
  segments: TranscriptSegment[];
}

/** System prompt for the chat across all recordings (docs/ARCHITECTURE.md → Chat). */
export function globalChatSystemPrompt(ctx: {
  today: string;
  index: GlobalIndexEntry[];
  excerpts: GlobalExcerpt[];
  persona?: string | null;
  useCases?: string[];
  contextProfile?: string;
  glossary?: string[];
}): string {
  const index = ctx.index
    .map(
      (r) =>
        `[${r.ref}] ${r.title} · ${r.date}${r.tldr ? `\n  ${r.tldr}` : ""}${
          r.openTasks.length ? `\n  Tareas abiertas: ${r.openTasks.join(" | ")}` : ""
        }`,
    )
    .join("\n");
  const excerpts = ctx.excerpts
    .map(
      (e) =>
        `<recording ref="${e.ref}" title="${e.title.replaceAll('"', "'")}" date="${e.date}">\n${formatTranscript(e.segments)}\n</recording>`,
    )
    .join("\n");
  return `Eres el asistente de las grabaciones del usuario (reuniones, clases, llamadas).
Hoy es ${ctx.today}. Responde usando SOLO el índice y los fragmentos de abajo.
- Cada grabación tiene una referencia (R1, R2…). Cita así: [R2 12:31] para un minuto concreto
  o [R2] para la grabación en general. Cita siempre que afirmes algo concreto.
- Si la respuesta no está en las grabaciones, dilo y sugiere qué buscar.
- Responde en el idioma de la pregunta, breve y directo. **negrita** para lo clave, listas con "- ";
  nada de HTML ni tablas. No inventes nombres, cifras ni fechas.

Sobre quien pregunta (para entender sus términos; no lo menciones):
<context>
${userContextBlock(ctx)}
</context>

<index>
${index || "(todavía no hay grabaciones)"}
</index>

<excerpts>
${excerpts || "(ningún fragmento coincide con la pregunta)"}
</excerpts>`;
}

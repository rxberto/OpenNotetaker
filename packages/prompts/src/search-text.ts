import type { TranscriptSegment } from "./analysis-prompt";
import { queryTerms } from "./global-chat";

/** Lowercase + no accents, one char per char, so indexes map back to the original text. */
function foldChars(text: string): string {
  let out = "";
  for (const ch of text) {
    const f = ch
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "");
    out += f.length === ch.length ? f : ch.toLowerCase().slice(0, ch.length).padEnd(ch.length, " ");
  }
  return out;
}

export type HighlightPart = { text: string; hit: boolean };

/**
 * Splits text into plain and matched runs for the query (accent/case-insensitive; a matched
 * stem highlights its whole word). Returns data, never HTML.
 */
export function highlight(text: string, query: string): HighlightPart[] {
  const terms = queryTerms(query);
  if (!terms.length || !text) return [{ text, hit: false }];
  const folded = foldChars(text);
  const marks = new Array<boolean>(text.length).fill(false);
  const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  for (const term of terms) {
    let from = 0;
    for (let i = folded.indexOf(term, from); i !== -1; i = folded.indexOf(term, from)) {
      from = i + term.length;
      if (isWord(folded[i - 1])) continue; // only matches at the start of a word
      let end = i + term.length;
      while (isWord(folded[end])) end++;
      for (let k = i; k < end; k++) marks[k] = true;
    }
  }
  const parts: HighlightPart[] = [];
  for (let i = 0; i < text.length; i++) {
    const hit = marks[i] as boolean;
    const last = parts.at(-1);
    if (last && last.hit === hit) last.text += text[i];
    else parts.push({ text: text[i] as string, hit });
  }
  return parts;
}

export interface SegmentHit {
  start: number;
  speaker: string;
  text: string;
  score: number;
}

/** The segments that best match the query (most distinct terms first, then earliest). */
export function matchSegments(
  segments: TranscriptSegment[],
  query: string,
  limit = 3,
): SegmentHit[] {
  const terms = queryTerms(query);
  if (!terms.length) return [];
  return segments
    .map((s) => {
      const parts = highlight(s.text, query);
      const hitText = parts
        .filter((p) => p.hit)
        .map((p) => foldChars(p.text))
        .join(" ");
      const score = terms.filter((t) => hitText.includes(t)).length;
      return { start: s.start, speaker: s.speaker, text: s.text, score };
    })
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || a.start - b.start)
    .slice(0, limit);
}

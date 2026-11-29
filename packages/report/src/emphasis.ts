/**
 * Minimal, safe emphasis for model text: ONLY `**bold**` is understood (never HTML or other
 * Markdown). Money amounts and percentages are also bolded automatically so key figures
 * stand out even when the model didn't mark them.
 */
export interface Run {
  text: string;
  strong: boolean;
}

// Matches only start at the beginning of a number (lookbehind), so a long run of digits is
// scanned once instead of once per position: linear time on any input (no ReDoS).
const AUTO =
  /((?<![\d.,])\d[\d.,]*\s?(?:€|EUR|\$|USD|euros?|dólares?)|(?:€|\$)\s?\d[\d.,]*|(?<![\d.,])\d+(?:[.,]\d+)?\s?%)/giu;

function autoRuns(text: string): Run[] {
  const runs: Run[] = [];
  let last = 0;
  for (const m of text.matchAll(AUTO)) {
    const i = m.index ?? 0;
    if (i > last) runs.push({ text: text.slice(last, i), strong: false });
    runs.push({ text: m[0], strong: true });
    last = i + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), strong: false });
  return runs;
}

export function parseEmphasis(input: string): Run[] {
  const parts = input.split("**");
  // Unbalanced markers: treat the trailing one as literal text, never as an open tag.
  const balanced = parts.length % 2 === 1;
  const runs: Run[] = [];
  parts.forEach((part, i) => {
    if (!part) return;
    const strong = balanced && i % 2 === 1;
    if (strong) runs.push({ text: part, strong: true });
    else runs.push(...autoRuns(balanced ? part : part.replace(/\*\*/g, "")));
  });
  // Merge neighbours with the same weight.
  return runs.reduce<Run[]>((acc, r) => {
    const prev = acc.at(-1);
    if (prev && prev.strong === r.strong) prev.text += r.text;
    else acc.push({ ...r });
    return acc;
  }, []);
}

/** Text without emphasis markers (for previews, notifications, copy as plain text). */
export const plainText = (input: string) => input.replace(/\*\*/g, "");

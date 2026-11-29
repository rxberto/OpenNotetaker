import type { TimedSegment } from "./plan";

/**
 * Objective defects that justify transcribing again with the other provider (hybrid mode).
 * Deliberately few and conservative: a silent recording or a one-person lecture are fine.
 */
export type TranscriptDefect = "truncated" | "looping" | "sparse";

const MIN_DURATION_S = 120;
const MIN_COVERAGE = 0.8;
const MAX_REPEATS = 5;
const MIN_WORDS_PER_MIN = 20;

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const norm = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function transcriptDefects(segments: TimedSegment[], durationS: number): TranscriptDefect[] {
  const defects: TranscriptDefect[] = [];
  const long = durationS > MIN_DURATION_S;
  const lastEnd = segments.reduce((max, s) => Math.max(max, s.end), 0);
  if (long && lastEnd < durationS * MIN_COVERAGE) defects.push("truncated");

  let run = 1;
  for (let i = 1; i < segments.length; i++) {
    const same = norm(segments[i]?.text ?? "") === norm(segments[i - 1]?.text ?? "");
    run = same && norm(segments[i]?.text ?? "") !== "" ? run + 1 : 1;
    if (run >= MAX_REPEATS) {
      defects.push("looping");
      break;
    }
  }

  const total = segments.reduce((sum, s) => sum + words(s.text), 0);
  if (long && total / (durationS / 60) < MIN_WORDS_PER_MIN) defects.push("sparse");
  return defects;
}

export const wordCount = (segments: TimedSegment[]) =>
  segments.reduce((sum, s) => sum + words(s.text), 0);

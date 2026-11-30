import type { SpeechProfile } from "./ffmpeg";
import type { TimedSegment } from "./plan";

/**
 * Objective defects that justify transcribing again with the other provider (hybrid mode).
 * Deliberately few and conservative: a silent recording or a one-person lecture are fine.
 * With a speech profile (ffmpeg silencedetect), "truncated" and "sparse" are measured against
 * the speech actually present, so a recorder left running in an empty room is NOT a defect
 * (before, that paid the other provider to transcribe the silence again).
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

export function transcriptDefects(
  segments: TimedSegment[],
  durationS: number,
  speech?: SpeechProfile,
): TranscriptDefect[] {
  const defects: TranscriptDefect[] = [];
  const spokenS = speech ? speech.speechS : durationS;
  const endS = speech ? speech.lastSpeechEndS : durationS;
  const long = durationS > MIN_DURATION_S && spokenS > MIN_DURATION_S;
  const lastEnd = segments.reduce((max, s) => Math.max(max, s.end), 0);
  if (long && lastEnd < endS * MIN_COVERAGE) defects.push("truncated");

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
  if (long && total / (spokenS / 60) < MIN_WORDS_PER_MIN) defects.push("sparse");
  return defects;
}

/** Defects that depend on how much speech there is (worth measuring silence before redoing). */
export const SPEECH_DEPENDENT_DEFECTS: TranscriptDefect[] = ["truncated", "sparse"];

export const wordCount = (segments: TimedSegment[]) =>
  segments.reduce((sum, s) => sum + words(s.text), 0);

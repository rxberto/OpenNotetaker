import { cosineSimilarity } from "./fbank";

/**
 * Picks which speaker of a recording is the user, by comparing each speaker's embedding with
 * the user's enrolled voiceprint. Conservative on purpose: it only names someone when one
 * speaker is clearly above the threshold AND clearly above every other speaker.
 * Calibrated on real speech (WeSpeaker ResNet34): same person ≈ 0.76–0.94 in 10 s blocks,
 * another person ≈ 0.22–0.34.
 */
export const VOICE_MATCH_THRESHOLD = 0.6;
export const VOICE_MATCH_MARGIN = 0.15;
/** Speakers with less speech than this are skipped (too little audio for a reliable match). */
export const VOICE_MIN_SPEECH_S = 8;

export interface SpeakerEmbedding {
  label: string;
  embedding: ArrayLike<number>;
}

export function matchSelf(
  enrolled: ArrayLike<number>,
  speakers: SpeakerEmbedding[],
): { label: string; similarity: number } | null {
  const scored = speakers
    .map((s) => ({ label: s.label, similarity: cosineSimilarity(enrolled, s.embedding) }))
    .sort((a, b) => b.similarity - a.similarity);
  const best = scored[0];
  if (!best || best.similarity < VOICE_MATCH_THRESHOLD) return null;
  const second = scored[1]?.similarity ?? Number.NEGATIVE_INFINITY;
  return best.similarity - second >= VOICE_MATCH_MARGIN ? best : null;
}

/** The longest segments of one speaker, up to `maxS` seconds in total (cleanest audio first). */
export function pickSpeakerSegments<T extends { start: number; end: number; speaker: string }>(
  segments: T[],
  label: string,
  maxS = 30,
): T[] {
  const own = segments
    .filter((s) => s.speaker === label && s.end - s.start >= 1)
    .sort((a, b) => b.end - b.start - (a.end - a.start));
  const picked: T[] = [];
  let total = 0;
  for (const s of own) {
    if (total >= maxS) break;
    picked.push(s);
    total += s.end - s.start;
  }
  return picked.sort((a, b) => a.start - b.start);
}

export const speechSeconds = (
  segments: { start: number; end: number; speaker: string }[],
  label: string,
) =>
  segments
    .filter((s) => s.speaker === label)
    .reduce((sum, s) => sum + Math.max(0, s.end - s.start), 0);

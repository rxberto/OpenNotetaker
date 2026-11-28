/** Pure helpers for chunked transcription (no ffmpeg here, so they are unit-testable). */

export interface Chunk {
  index: number;
  /** Start in the original audio, seconds. */
  start: number;
  /** Length of the chunk, seconds (includes the overlap with the next chunk). */
  duration: number;
}

export interface TimedSegment {
  start: number;
  end: number;
  speaker: string;
  text: string;
}

/**
 * Splits audio longer than `maxS` into chunks of at most `maxS` seconds that overlap by
 * `overlapS`, so no word is lost at a boundary. Audio that fits returns a single chunk.
 */
export function planChunks(durationS: number, maxS: number, overlapS = 5): Chunk[] {
  if (durationS <= maxS) return [{ index: 0, start: 0, duration: durationS }];
  const step = maxS - overlapS;
  const chunks: Chunk[] = [];
  for (let start = 0, index = 0; start < durationS; start += step, index++) {
    const duration = Math.min(maxS, durationS - start);
    chunks.push({ index, start, duration });
    if (start + duration >= durationS) break;
  }
  return chunks;
}

/**
 * Merges per-chunk segments into one timeline. Timestamps are shifted by the chunk start;
 * a segment that starts inside the overlap already covered by the previous chunk is dropped.
 * Speaker labels can't be matched across chunks yet, so chunks after the first get a suffix
 * (S1-2 = speaker S1 of chunk 2); the analysis step unifies them (speaker_map).
 */
export function mergeChunkSegments(
  chunks: Chunk[],
  perChunk: TimedSegment[][],
  overlapS = 5,
): TimedSegment[] {
  const merged: TimedSegment[] = [];
  chunks.forEach((chunk, i) => {
    const segments = perChunk[i] ?? [];
    const skipBefore = i === 0 ? -1 : overlapS / 2;
    for (const s of segments) {
      if (s.start < skipBefore) continue;
      merged.push({
        start: s.start + chunk.start,
        end: s.end + chunk.start,
        speaker: chunks.length > 1 && i > 0 ? `${s.speaker}-${i + 1}` : s.speaker,
        text: s.text,
      });
    }
  });
  return merged.sort((a, b) => a.start - b.start);
}

export interface SpeakerStat {
  speaker: string;
  talkS: number;
  share: number;
  turns: number;
}

export interface SpeakerStats {
  durationS: number;
  speakers: SpeakerStat[];
  turns: number;
  /** Objective conversation dynamics (analyses created before it was added don't have it). */
  dynamics?: import("./dynamics").ConversationDynamics;
}

/** Talk time and turns per speaker, computed locally (never by the LLM). */
export function speakerStats(segments: TimedSegment[], durationS: number): SpeakerStats {
  const talk = new Map<string, { talkS: number; turns: number }>();
  let previous: string | undefined;
  let turns = 0;
  for (const s of segments) {
    const entry = talk.get(s.speaker) ?? { talkS: 0, turns: 0 };
    entry.talkS += Math.max(0, s.end - s.start);
    if (s.speaker !== previous) {
      entry.turns += 1;
      turns += 1;
      previous = s.speaker;
    }
    talk.set(s.speaker, entry);
  }
  const total = [...talk.values()].reduce((sum, v) => sum + v.talkS, 0) || 1;
  const speakers = [...talk.entries()]
    .map(([speaker, v]) => ({
      speaker,
      talkS: Math.round(v.talkS * 10) / 10,
      share: Math.round((v.talkS / total) * 1000) / 1000,
      turns: v.turns,
    }))
    .sort((a, b) => b.talkS - a.talkS);
  return { durationS, speakers, turns };
}

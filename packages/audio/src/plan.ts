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
 * Merges per-chunk segments into one timeline.
 * - Timestamps are shifted by the chunk start.
 * - Each overlap is cut at its midpoint: the earlier chunk keeps what starts before it, the
 *   later chunk what starts after it (no duplicated text, nothing lost).
 * - Speakers are matched across chunks: the overlap is the same audio transcribed twice, so a
 *   label in the later chunk takes the label of the earlier-chunk speaker it overlaps most
 *   (one-to-one, at least 1 s of shared talk). Labels that can't be matched (someone silent in
 *   the overlap) get a suffix (S1-2 = speaker S1 of chunk 2); the analysis step unifies those.
 */
export function mergeChunkSegments(
  chunks: Chunk[],
  perChunk: TimedSegment[][],
  _overlapS = 5,
): TimedSegment[] {
  const absolute = chunks.map((chunk, i) =>
    (perChunk[i] ?? []).map((s) => ({
      ...s,
      start: s.start + chunk.start,
      end: s.end + chunk.start,
    })),
  );
  if (chunks.length <= 1) return (absolute[0] ?? []).sort((a, b) => a.start - b.start);

  const used = new Set<string>();
  const labeled: TimedSegment[][] = [];
  absolute.forEach((segments, i) => {
    let map: Map<string, string>;
    if (i === 0) {
      map = new Map(segments.map((s) => [s.speaker, s.speaker]));
    } else {
      const prev = chunks[i - 1] as Chunk;
      const chunk = chunks[i] as Chunk;
      map = matchSpeakers(
        labeled[i - 1] ?? [],
        segments,
        chunk.start,
        Math.min(prev.start + prev.duration, chunk.start + chunk.duration),
        i + 1,
        used,
      );
    }
    const out = segments.map((s) => ({ ...s, speaker: map.get(s.speaker) ?? s.speaker }));
    for (const s of out) used.add(s.speaker);
    labeled.push(out);
  });

  const midpoint = (i: number) => {
    const prev = chunks[i - 1] as Chunk;
    return (chunks[i]?.start ?? 0) / 2 + (prev.start + prev.duration) / 2;
  };
  const merged: TimedSegment[] = [];
  labeled.forEach((segments, i) => {
    const lo = i === 0 ? Number.NEGATIVE_INFINITY : midpoint(i);
    const hi = i === chunks.length - 1 ? Number.POSITIVE_INFINITY : midpoint(i + 1);
    for (const s of segments) if (s.start >= lo && s.start < hi) merged.push(s);
  });
  return merged.sort((a, b) => a.start - b.start);
}

const MIN_SHARED_S = 1;

/** Later-chunk label → earlier-chunk label, by talk time shared inside the overlap window. */
function matchSpeakers(
  previous: TimedSegment[],
  current: TimedSegment[],
  windowStart: number,
  windowEnd: number,
  chunkNumber: number,
  used: Set<string>,
): Map<string, string> {
  const clip = (s: TimedSegment) => [Math.max(s.start, windowStart), Math.min(s.end, windowEnd)];
  const scores = new Map<string, number>();
  for (const c of current) {
    const [c0, c1] = clip(c) as [number, number];
    if (c1 <= c0) continue;
    for (const p of previous) {
      const [p0, p1] = clip(p) as [number, number];
      const shared = Math.min(c1, p1) - Math.max(c0, p0);
      if (shared <= 0) continue;
      const key = `${c.speaker}\u0000${p.speaker}`;
      scores.set(key, (scores.get(key) ?? 0) + shared);
    }
  }
  const map = new Map<string, string>();
  const taken = new Set<string>();
  for (const [key, shared] of [...scores.entries()].sort((a, b) => b[1] - a[1])) {
    if (shared < MIN_SHARED_S) break;
    const [cur, prev] = key.split("\u0000") as [string, string];
    if (map.has(cur) || taken.has(prev)) continue;
    map.set(cur, prev);
    taken.add(prev);
  }
  for (const label of new Set(current.map((s) => s.speaker))) {
    if (map.has(label)) continue;
    let candidate = `${label}-${chunkNumber}`;
    for (let n = 2; used.has(candidate) || taken.has(candidate); n++) {
      candidate = `${label}-${chunkNumber}.${n}`;
    }
    map.set(label, candidate);
    taken.add(candidate);
  }
  return map;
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

import type { TimedSegment } from "./plan";

/**
 * "Remove a stretch" (someone left the room, a private aside): everything said in [start, end)
 * disappears and what comes after moves back by the removed length. A segment that overlaps the
 * stretch is dropped whole, so no words from it survive. Pure, unit-tested.
 */
export function cutSpan<T extends { start: number; end: number }>(
  items: T[],
  start: number,
  end: number,
): { kept: T[]; removed: number } {
  const cut = Math.max(0, end - start);
  const kept: T[] = [];
  let removed = 0;
  for (const it of items) {
    if (it.end <= start) kept.push(it);
    else if (it.start >= end) kept.push({ ...it, start: it.start - cut, end: it.end - cut });
    else removed++;
  }
  return { kept, removed };
}

export const cutSegments = (segments: TimedSegment[], start: number, end: number) =>
  cutSpan(segments, start, end);

/** Valid stretch: at least 1 s, inside the audio, and not the whole recording (delete it instead). */
export function validSpan(start: number, end: number, durationS: number): boolean {
  return (
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    start >= 0 &&
    end <= durationS + 0.5 &&
    end - start >= 1 &&
    end - start < durationS - 1
  );
}

export interface Span {
  start: number;
  end: number;
}

/**
 * Several stretches removed at once (e.g. trim the start AND the end): applied from the last to
 * the first, so each one's times are still the original ones. Pure.
 */
export function cutSpans<T extends { start: number; end: number }>(items: T[], spans: Span[]) {
  let kept = items;
  let removed = 0;
  for (const s of [...spans].sort((a, b) => b.start - a.start)) {
    const r = cutSpan(kept, s.start, s.end);
    kept = r.kept;
    removed += r.removed;
  }
  return { kept, removed };
}

/** The parts of [0, durationS) that stay once `spans` are removed (sorted, merged). Pure. */
export function keptRanges(spans: Span[], durationS: number): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  let at = 0;
  for (const s of sorted) {
    if (s.start > at) out.push({ start: at, end: Math.min(s.start, durationS) });
    at = Math.max(at, s.end);
  }
  if (at < durationS) out.push({ start: at, end: durationS });
  return out.filter((r) => r.end - r.start > 0.05);
}

/** Valid set of stretches: each valid, no overlaps, and something must remain. */
export function validSpans(spans: Span[], durationS: number): boolean {
  if (spans.length === 0 || spans.length > 10) return false;
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i] as Span;
    if (!(s.end - s.start >= 1 && s.start >= 0 && s.end <= durationS + 0.5)) return false;
    if (i > 0 && s.start < (sorted[i - 1] as Span).end) return false;
  }
  const removed = sorted.reduce((n, s) => n + (Math.min(s.end, durationS) - s.start), 0);
  return durationS - removed > 1;
}

/** Where second `t` lands once `spans` are removed; null if it falls inside one. Pure. */
export function shiftTime(t: number, spans: Span[]): number | null {
  let shift = 0;
  for (const s of spans) {
    if (t >= s.start && t < s.end) return null;
    if (t >= s.end) shift += s.end - s.start;
  }
  return t - shift;
}

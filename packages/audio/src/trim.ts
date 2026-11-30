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

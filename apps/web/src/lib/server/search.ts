import "server-only";
import type { TimedSegment } from "@opennotetaker/audio";
import { rankRecordings, schema } from "@opennotetaker/db";
import { matchSegments, type SegmentHit, type StoredAnalysis } from "@opennotetaker/prompts";
import { analysisSpeakerNames, nameSpeakers } from "@opennotetaker/report";
import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

export interface SearchResult {
  recordingId: string;
  title: string;
  recordedAt: Date;
  tldr: string | null;
  hits: SegmentHit[];
}

const MAX = 20;

/**
 * Full-text search over the user's recordings: transcript matches (Postgres FTS, spanish
 * stemming) ranked first, then title/summary matches; each with its best matching moments.
 */
export async function searchRecordings(
  userId: string,
  query: string,
  /** Word for unnamed speakers in the summaries ("Hablante 2"). */
  speakerWord?: string,
): Promise<SearchResult[]> {
  const q = query.trim().slice(0, 200);
  if (q.length < 2) return [];
  const db = getDb();
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const [ranked, byTitle] = await Promise.all([
    rankRecordings(db, userId, q, MAX),
    db
      .select({ id: schema.recordings.id })
      .from(schema.recordings)
      .leftJoin(schema.analyses, eq(schema.analyses.recordingId, schema.recordings.id))
      .where(
        and(
          eq(schema.recordings.userId, userId),
          or(
            ilike(schema.recordings.title, like),
            sql`${schema.analyses.data}->'summary'->>'tldr' ilike ${like}`,
          ),
        ),
      )
      .orderBy(desc(schema.recordings.recordedAt))
      .limit(MAX),
  ]);
  const ids = [
    ...new Set([...ranked.map((r) => r.recordingId), ...byTitle.map((r) => r.id)]),
  ].slice(0, MAX);
  if (!ids.length) return [];

  const [recs, transcripts, analyses] = await Promise.all([
    db.query.recordings.findMany({
      where: and(eq(schema.recordings.userId, userId), inArray(schema.recordings.id, ids)),
      columns: { id: true, title: true, recordedAt: true, createdAt: true, speakerNames: true },
    }),
    db.query.transcripts.findMany({
      where: inArray(schema.transcripts.recordingId, ids),
      orderBy: desc(schema.transcripts.createdAt),
      columns: { recordingId: true, segments: true },
    }),
    db.query.analyses.findMany({
      where: inArray(schema.analyses.recordingId, ids),
      orderBy: desc(schema.analyses.createdAt),
      columns: { recordingId: true, data: true },
    }),
  ]);
  return ids.flatMap((id) => {
    const rec = recs.find((r) => r.id === id);
    if (!rec) return [];
    const analysis = analyses.find((a) => a.recordingId === id)?.data as StoredAnalysis | undefined;
    const segments = (transcripts.find((t) => t.recordingId === id)?.segments ??
      []) as TimedSegment[];
    return [
      {
        recordingId: id,
        title: rec.title ?? analysis?.title ?? "Grabación",
        recordedAt: rec.recordedAt ?? rec.createdAt,
        tldr: analysis
          ? nameSpeakers(
              analysis.summary.tldr,
              analysisSpeakerNames(analysis, rec.speakerNames, speakerWord),
            )
          : null,
        hits: matchSegments(segments, q),
      },
    ];
  });
}

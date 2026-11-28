import { sql } from "drizzle-orm";
import type { Db } from "./client";

export interface RankedRecording {
  recordingId: string;
  rank: number;
}

/**
 * The user's recordings whose transcript best matches a free-text question (Postgres FTS,
 * `spanish` config). The OR between terms makes natural questions match: a question rarely
 * contains every word of the answer.
 */
export async function rankRecordings(
  db: Db,
  userId: string,
  query: string,
  limit = 5,
  /** Only rank within these recordings (chat scoped to some meetings). */
  onlyIds?: string[],
): Promise<RankedRecording[]> {
  const words = query
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.filter((w) => w.length > 2)
    .slice(0, 12);
  if (!words?.length) return [];
  const orQuery = words.join(" or ");
  const rows = await db.execute<{ recording_id: string; rank: number }>(sql`
    select t.recording_id, max(ts_rank(t.search, q)) as rank
    from transcripts t
    join recordings r on r.id = t.recording_id,
      websearch_to_tsquery('spanish', ${orQuery}) q
    where r.user_id = ${userId} and t.search @@ q
      ${onlyIds?.length ? sql`and r.id = any(${sql.raw(`'{${onlyIds.filter((i) => /^[0-9a-f-]{36}$/i.test(i)).join(",")}}'`)}::uuid[])` : sql``}
    group by t.recording_id
    order by rank desc
    limit ${limit}`);
  return rows.map((r) => ({ recordingId: r.recording_id, rank: Number(r.rank) }));
}

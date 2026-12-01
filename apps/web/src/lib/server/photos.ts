import "server-only";
import { schema } from "@opennotetaker/db";
import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";

export interface PhotoView {
  id: string;
  t: number;
  caption: string | null;
  /** Still being explained (shown as such, and the page refreshes, for a few minutes). */
  pending: boolean;
  /** The explanation was skipped (monthly cap) or failed: the photo stays without it. */
  unexplained: boolean;
  orientation: number;
  src: string;
}

/** A photo still "pending" after this long won't be explained (worker stopped, queue lost). */
const PENDING_MS = 10 * 60_000;

export async function listPhotos(userId: string, recordingId: string): Promise<PhotoView[]> {
  const P = schema.photos;
  const rows = await getDb()
    .select()
    .from(P)
    .where(and(eq(P.recordingId, recordingId), eq(P.userId, userId)))
    .orderBy(asc(P.t));
  return rows.map((p) => ({
    id: p.id,
    t: p.t,
    caption: p.caption,
    pending: p.captionStatus === "pending" && Date.now() - p.createdAt.getTime() < PENDING_MS,
    unexplained:
      p.captionStatus !== "done" &&
      !(p.captionStatus === "pending" && Date.now() - p.createdAt.getTime() < PENDING_MS),
    orientation: p.orientation,
    src: `/api/recordings/${recordingId}/photos/${p.id}`,
  }));
}

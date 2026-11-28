import { canTransition, type ErrorKind, type RecordingStatus } from "@opennotetaker/core";
import type { Db } from "@opennotetaker/db";
import { schema } from "@opennotetaker/db";
import { eq } from "drizzle-orm";

/** Moves a recording to `to` if the state machine allows it; returns whether it moved. */
export async function setStatus(
  db: Db,
  recordingId: string,
  from: RecordingStatus,
  to: RecordingStatus,
  extra: Partial<typeof schema.recordings.$inferInsert> = {},
): Promise<boolean> {
  if (from !== to && !canTransition(from, to)) return false;
  await db
    .update(schema.recordings)
    .set({ status: to, errorKind: null, errorMsg: null, ...extra })
    .where(eq(schema.recordings.id, recordingId));
  return true;
}

export async function markError(
  db: Db,
  recordingId: string,
  status: "failed" | "quota_blocked",
  kind: ErrorKind,
  message: string,
) {
  await db
    .update(schema.recordings)
    // Short technical message only, never content (CLAUDE.md → seguridad).
    .set({ status, errorKind: kind, errorMsg: message.slice(0, 300) })
    .where(eq(schema.recordings.id, recordingId));
}

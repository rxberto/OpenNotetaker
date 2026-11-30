import { schema } from "@opennotetaker/db";
import { eq, sql } from "drizzle-orm";
import { QUEUES } from "../queues";
import type { PipelineContext } from "./context";

/**
 * Runs at boot, before any job is picked up. There is ONE worker (it owns migrations), so
 * nothing can legitimately be running at this point: whatever a killed or redeployed worker
 * left behind is cleaned up now instead of blocking a recording until the 2 h job expiry.
 * - transcription locks are released;
 * - paid requests that never returned are marked "lost" (maybe billed: they count as possible
 *   spend and towards the per-chunk retry cap);
 * - pipeline jobs stuck "active" are failed, so pg-boss retries them right away.
 */
export async function recoverInterrupted(ctx: PipelineContext) {
  const { db, boss, log } = ctx;
  await db.delete(schema.sttLocks);
  const lost = await db
    .update(schema.sttAttempts)
    .set({ status: "lost", finishedAt: new Date(), error: "worker stopped mid-request" })
    .where(eq(schema.sttAttempts.status, "started"))
    .returning({ id: schema.sttAttempts.id });

  const queues = [QUEUES.download, QUEUES.transcribe, QUEUES.analyze, QUEUES.trim];
  const stuck = await db.execute<{ id: string; name: string }>(
    sql`select id::text as id, name from pgboss.job where state = 'active' and name in (${sql.join(
      queues.map((q) => sql`${q}`),
      sql`, `,
    )})`,
  );
  const rows = [...stuck] as { id: string; name: string }[];
  for (const q of queues) {
    const ids = rows.filter((r) => r.name === q).map((r) => r.id);
    if (ids.length > 0) await boss.fail(q, ids, { message: "worker restarted" });
  }
  if (lost.length > 0 || rows.length > 0) {
    log.warn({ lostAttempts: lost.length, stuckJobs: rows.length }, "recovered interrupted work");
  }
}

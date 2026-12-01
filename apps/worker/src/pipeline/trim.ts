import { randomUUID } from "node:crypto";
import { rm, stat } from "node:fs/promises";
import path from "node:path";
import { cutAudio, cutSegments, cutSpan, probeAudio, validSpan } from "@opennotetaker/audio";
import { PipelineError } from "@opennotetaker/core";
import { schema } from "@opennotetaker/db";
import { and, desc, eq, ne } from "drizzle-orm";
import { QUEUES } from "../queues";
import type { PipelineContext } from "./context";
import { claimSttLock, enqueueAnalyze } from "./transcribe";

export interface TrimJob {
  recordingId: string;
  start: number;
  end: number;
}

/**
 * "Remove a stretch": cuts [start, end) out of the audio AND out of everything derived from it,
 * so no trace of what was said there remains in the app:
 * - the audio file is re-encoded without it (the old file is deleted);
 * - the transcript loses every segment that overlaps it; later ones move back;
 * - other transcripts of the recording (another provider) and paid chunks are deleted;
 * - photos taken during it are deleted; later ones move back;
 * - the analysis and this recording's chat are deleted (they may quote it); the analysis is
 *   redone on the new text (one LLM call); highlights inside it go, later ones move back.
 * Irreversible by design. Copies outside the app (Plaud, a Drive archive, backups until they
 * rotate) are not touched: see docs/PRIVACY.md.
 */
export async function trimStep(ctx: PipelineContext, job: TrimJob) {
  const { db, providers, env, log } = ctx;
  const { recordingId, start, end } = job;
  const rec = await db.query.recordings.findFirst({ where: eq(schema.recordings.id, recordingId) });
  if (!rec?.audioRef || !rec.durationS)
    return log.warn({ recordingId }, "trim: recording or audio missing");
  if (!validSpan(start, end, rec.durationS)) {
    throw new PipelineError("fatal", "trim: invalid stretch");
  }
  const holder = randomUUID();
  if (!(await claimSttLock(ctx, recordingId, holder))) {
    throw new PipelineError("retryable", "Another job is processing this recording");
  }
  const original = providers.storage.resolve(rec.audioRef);
  const nextRef = path.posix.join(path.posix.dirname(rec.audioRef), `audio-${Date.now()}.m4a`);
  const next = providers.storage.resolve(nextRef);
  let committed = false;
  const droppedPhotos: string[] = [];
  const redescribe: string[] = [];
  try {
    await cutAudio(original, next, { start, end, durationS: rec.durationS }, env.FFMPEG_PATH);
    const { durationS } = await probeAudio(next, env.FFPROBE_PATH);
    const bytes = (await stat(next)).size;

    await db.transaction(async (tx) => {
      const T = schema.transcripts;
      const latest = await tx.query.transcripts.findFirst({
        where: eq(T.recordingId, recordingId),
        orderBy: desc(T.createdAt),
      });
      if (latest) {
        const { kept } = cutSegments(latest.segments, start, end);
        await tx
          .update(T)
          .set({ segments: kept, text: kept.map((s) => s.text).join(" ") })
          .where(eq(T.id, latest.id));
        await tx.delete(T).where(and(eq(T.recordingId, recordingId), ne(T.id, latest.id)));
      }
      await tx
        .delete(schema.transcriptChunks)
        .where(eq(schema.transcriptChunks.recordingId, recordingId));
      await tx.delete(schema.analyses).where(eq(schema.analyses.recordingId, recordingId));
      await tx.delete(schema.chats).where(eq(schema.chats.recordingId, recordingId));

      const H = schema.highlights;
      const hs = await tx.select().from(H).where(eq(H.recordingId, recordingId));
      const { kept: keptH } = cutSpan(
        hs.map((h) => ({ ...h, start: h.startS, end: h.endS })),
        start,
        end,
      );
      const keepIds = new Set(keptH.map((h) => h.id));
      for (const h of hs) if (!keepIds.has(h.id)) await tx.delete(H).where(eq(H.id, h.id));
      for (const h of keptH) {
        const t = h.t >= end ? h.t - (end - start) : Math.min(h.t, start);
        await tx.update(H).set({ startS: h.start, endS: h.end, t }).where(eq(H.id, h.id));
      }

      // Photos: inside the stretch they go (file too, after commit); later ones move back.
      const P = schema.photos;
      const ps = await tx.select().from(P).where(eq(P.recordingId, recordingId));
      for (const p of ps) {
        if (p.t >= start && p.t < end) {
          await tx.delete(P).where(eq(P.id, p.id));
          droppedPhotos.push(p.ref);
          continue;
        }
        // Its explanation was written from [t-120 s, t+60 s] of the transcript: if that touched
        // the stretch it may quote it, so it is cleared and written again from the new text.
        const quotesStretch = p.t - 120 < end && p.t + 60 > start;
        await tx
          .update(P)
          .set({
            t: p.t >= end ? p.t - (end - start) : p.t,
            ...(quotesStretch ? { caption: null, captionStatus: "pending" as const } : {}),
          })
          .where(eq(P.id, p.id));
        if (quotesStretch) redescribe.push(p.id);
      }

      await tx
        .update(schema.recordings)
        .set({
          audioRef: nextRef,
          audioMime: "audio/mp4",
          audioBytes: bytes,
          durationS,
          status: "transcribed",
          errorKind: null,
          errorMsg: null,
          // A Drive copy made before still has the stretch: archive again (if enabled).
          archivedAt: null,
        })
        .where(eq(schema.recordings.id, recordingId));
      await tx.insert(schema.auditLog).values({
        userId: rec.userId,
        action: "recording.trimmed",
        target: `${recordingId} ${Math.round(end - start)}s`,
      });
    });
    committed = true;
    if (nextRef !== rec.audioRef) await rm(original, { force: true });
    for (const ref of droppedPhotos) await rm(providers.storage.resolve(ref), { force: true });
    log.info({ recordingId, removedS: Math.round(end - start) }, "recording trimmed");
    await enqueueAnalyze(ctx, recordingId);
    for (const photoId of redescribe) {
      await ctx.boss.send(
        QUEUES.photo,
        { photoId },
        { singletonKey: `photo:${photoId}:${Date.now()}` },
      );
    }
  } catch (err) {
    if (committed) throw err; // the new audio is in use: never delete it
    await rm(next, { force: true }).catch(() => {});
    // Nothing changed: the recording stays as it was.
    await db
      .update(schema.recordings)
      .set({ status: "done" })
      .where(and(eq(schema.recordings.id, recordingId), eq(schema.recordings.status, "analyzing")));
    throw err;
  } finally {
    await db
      .delete(schema.sttLocks)
      .where(and(eq(schema.sttLocks.recordingId, recordingId), eq(schema.sttLocks.holder, holder)))
      .catch(() => {});
  }
}

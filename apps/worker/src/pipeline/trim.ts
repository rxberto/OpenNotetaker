import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import {
  cutSpans,
  keepAudio,
  keptRanges,
  probeAudio,
  type Span,
  shiftTime,
  validSpans,
} from "@opennotetaker/audio";
import { PipelineError } from "@opennotetaker/core";
import { schema } from "@opennotetaker/db";
import { and, desc, eq, ne } from "drizzle-orm";
import { QUEUES } from "../queues";
import type { PipelineContext } from "./context";
import { claimSttLock, enqueueAnalyze } from "./transcribe";

/**
 * "Edit the recording" in one job:
 * - `remove`: stretches cut out of the recording (a bathroom break, trimming the start or end);
 * - `extract`: one stretch copied into a NEW recording (its audio, transcript, photos and
 *   highlights), analysed on its own. To "move" it, the same stretch is also in `remove`.
 * Older jobs carry a single { start, end } to remove.
 */
export interface TrimJob {
  recordingId: string;
  start?: number;
  end?: number;
  remove?: Span[];
  extract?: { start: number; end: number; title: string | null } | null;
}

/** SHA-256 of a file (streamed): the new audio's fingerprint, so its Drive copy is refreshed. */
async function fileSha256(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

const clock = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Removing a stretch takes it out of the audio AND everything derived from it, so no trace of
 * what was said there remains in the app:
 * - the audio file is re-encoded without it (the old file is deleted);
 * - the transcript loses every segment that overlaps it; later ones move back;
 * - other transcripts of the recording (another provider) and paid chunks are deleted;
 * - photos taken during it are deleted, later ones move back, and nearby explanations that could
 *   quote it are written again;
 * - the analysis and this recording's chat are deleted (they may quote it); the analysis is
 *   redone on the new text (one LLM call); highlights inside it go, later ones move back.
 * Irreversible by design. Copies outside the app (Plaud, a Drive archive, backups until they
 * rotate) are not touched: see docs/PRIVACY.md.
 */
export async function trimStep(ctx: PipelineContext, job: TrimJob) {
  const { db, log } = ctx;
  const { recordingId } = job;
  const remove: Span[] =
    job.remove ??
    (job.start != null && job.end != null ? [{ start: job.start, end: job.end }] : []);
  const extract = job.extract ?? null;
  const rec = await db.query.recordings.findFirst({ where: eq(schema.recordings.id, recordingId) });
  if (!rec?.audioRef || !rec.durationS) {
    return log.warn({ recordingId }, "edit: recording or audio missing");
  }
  const durationS = rec.durationS;
  if (remove.length > 0 && !validSpans(remove, durationS)) {
    throw new PipelineError("fatal", "edit: invalid stretches");
  }
  if (
    extract &&
    !(extract.start >= 0 && extract.end <= durationS + 0.5 && extract.end - extract.start >= 1)
  ) {
    throw new PipelineError("fatal", "edit: invalid stretch to separate");
  }
  if (remove.length === 0 && !extract) return;

  const holder = randomUUID();
  if (!(await claimSttLock(ctx, recordingId, holder))) {
    throw new PipelineError("retryable", "Another job is processing this recording");
  }
  try {
    if (extract) await extractStep(ctx, rec, extract);
    if (remove.length > 0) await removeSpans(ctx, rec, remove);
    else {
      await db
        .update(schema.recordings)
        .set({ status: "done" })
        .where(
          and(eq(schema.recordings.id, recordingId), eq(schema.recordings.status, "analyzing")),
        );
    }
  } catch (err) {
    // Nothing changed in the original if the removal didn't commit: back to "done".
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

type Rec = typeof schema.recordings.$inferSelect;

/** Copies one stretch into a new recording (then analysed on its own). */
async function extractStep(
  ctx: PipelineContext,
  rec: Rec,
  ex: { start: number; end: number; title: string | null },
) {
  const { db, providers, env, log } = ctx;
  const end = Math.min(ex.end, rec.durationS ?? ex.end);
  const newId = randomUUID();
  const ref = `${rec.userId}/${newId}/audio.m4a`;
  const file = providers.storage.resolve(ref);
  await mkdir(path.dirname(file), { recursive: true });
  const copied: string[] = [];
  try {
    await keepAudio(
      providers.storage.resolve(rec.audioRef as string),
      file,
      [{ start: ex.start, end }],
      env.FFMPEG_PATH,
    );
    const { durationS } = await probeAudio(file, env.FFPROBE_PATH);
    const bytes = (await stat(file)).size;
    const inside = (t: number) => t >= ex.start && t < end;
    const shift = <T extends { start: number; end: number }>(s: T) => ({
      ...s,
      start: Math.max(0, s.start - ex.start),
      end: Math.min(durationS, s.end - ex.start),
    });

    await db.transaction(async (tx) => {
      const latest = await tx.query.transcripts.findFirst({
        where: eq(schema.transcripts.recordingId, rec.id),
        orderBy: desc(schema.transcripts.createdAt),
      });
      const title =
        ex.title?.trim().slice(0, 200) ||
        `${rec.title ?? "Grabación"} · ${clock(ex.start)}–${clock(end)}`;
      await tx.insert(schema.recordings).values({
        id: newId,
        userId: rec.userId,
        source: "upload",
        externalId: `split:${rec.id}:${Math.round(ex.start)}-${Math.round(end)}:${Date.now()}`,
        title,
        recordedAt: rec.recordedAt ? new Date(rec.recordedAt.getTime() + ex.start * 1000) : null,
        durationS,
        language: rec.language,
        status: latest ? "transcribed" : "stored",
        audioMime: "audio/mp4",
        audioBytes: bytes,
        audioSha256: await fileSha256(file),
        storage: "local",
        audioRef: ref,
        speakerNames: rec.speakerNames,
      });
      if (latest) {
        // Segments that overlap the stretch, moved to start at 0 (a boundary one is clipped).
        const segments = latest.segments
          .filter((s) => s.end > ex.start && s.start < end)
          .map(shift);
        await tx.insert(schema.transcripts).values({
          recordingId: newId,
          provider: latest.provider,
          model: latest.model,
          route: "split",
          language: latest.language,
          text: segments.map((s) => s.text).join(" "),
          segments,
        });
      }
      const H = schema.highlights;
      for (const h of await tx.select().from(H).where(eq(H.recordingId, rec.id))) {
        if (!inside(h.t)) continue;
        const s = shift({ start: h.startS, end: h.endS });
        await tx.insert(H).values({
          recordingId: newId,
          userId: h.userId,
          t: h.t - ex.start,
          startS: s.start,
          endS: s.end,
          title: h.title,
          summary: h.summary,
        });
      }
      const P = schema.photos;
      for (const p of await tx.select().from(P).where(eq(P.recordingId, rec.id))) {
        if (!inside(p.t)) continue;
        const photoRef = `${rec.userId}/${newId}/photos/${path.posix.basename(p.ref)}`;
        const dest = providers.storage.resolve(photoRef);
        await mkdir(path.dirname(dest), { recursive: true });
        await copyFile(providers.storage.resolve(p.ref), dest);
        copied.push(dest);
        await tx.insert(P).values({
          recordingId: newId,
          userId: p.userId,
          t: p.t - ex.start,
          ref: photoRef,
          mime: p.mime,
          bytes: p.bytes,
          orientation: p.orientation,
          caption: p.caption,
          captionStatus: p.captionStatus,
        });
      }
      await tx.insert(schema.auditLog).values({
        userId: rec.userId,
        action: "recording.split",
        target: `${rec.id} → ${newId} ${Math.round(end - ex.start)}s`,
      });
    });
  } catch (err) {
    await rm(path.dirname(file), { recursive: true, force: true }).catch(() => {});
    throw err;
  }
  log.info({ recordingId: rec.id, newRecordingId: newId }, "stretch separated");
  await enqueueAnalyze(ctx, newId);
}

/** Removes `spans` from the recording and everything derived from it. */
async function removeSpans(ctx: PipelineContext, rec: Rec, spans: Span[]) {
  const { db, providers, env, log } = ctx;
  const recordingId = rec.id;
  const durationS = rec.durationS as number;
  const original = providers.storage.resolve(rec.audioRef as string);
  const nextRef = path.posix.join(
    path.posix.dirname(rec.audioRef as string),
    `audio-${Date.now()}.m4a`,
  );
  const next = providers.storage.resolve(nextRef);
  const droppedPhotos: string[] = [];
  const redescribe: string[] = [];
  const removedS = spans.reduce((n, s) => n + (Math.min(s.end, durationS) - s.start), 0);
  try {
    await keepAudio(original, next, keptRanges(spans, durationS), env.FFMPEG_PATH);
  } catch (err) {
    await rm(next, { force: true }).catch(() => {});
    throw err;
  }
  let committed = false;
  try {
    const probed = await probeAudio(next, env.FFPROBE_PATH);
    const bytes = (await stat(next)).size;
    const sha = await fileSha256(next);
    await db.transaction(async (tx) => {
      const T = schema.transcripts;
      const latest = await tx.query.transcripts.findFirst({
        where: eq(T.recordingId, recordingId),
        orderBy: desc(T.createdAt),
      });
      if (latest) {
        const { kept } = cutSpans(latest.segments, spans);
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
      const { kept: keptH } = cutSpans(
        hs.map((h) => ({ ...h, start: h.startS, end: h.endS })),
        spans,
      );
      const keepIds = new Set(keptH.map((h) => h.id));
      for (const h of hs) if (!keepIds.has(h.id)) await tx.delete(H).where(eq(H.id, h.id));
      for (const h of keptH) {
        const t = shiftTime(h.t, spans) ?? h.start;
        await tx.update(H).set({ startS: h.start, endS: h.end, t }).where(eq(H.id, h.id));
      }

      // Photos: inside a stretch they go (file too, after commit); the rest move back, and an
      // explanation written from [t-120 s, t+60 s] that touched a stretch is written again.
      const P = schema.photos;
      for (const p of await tx.select().from(P).where(eq(P.recordingId, recordingId))) {
        const t = shiftTime(p.t, spans);
        if (t === null) {
          await tx.delete(P).where(eq(P.id, p.id));
          droppedPhotos.push(p.ref);
          continue;
        }
        const quotes = spans.some((s) => p.t - 120 < s.end && p.t + 60 > s.start);
        await tx
          .update(P)
          .set({ t, ...(quotes ? { caption: null, captionStatus: "pending" as const } : {}) })
          .where(eq(P.id, p.id));
        if (quotes) redescribe.push(p.id);
      }

      await tx
        .update(schema.recordings)
        .set({
          audioRef: nextRef,
          audioMime: "audio/mp4",
          audioBytes: bytes,
          audioSha256: sha,
          durationS: probed.durationS,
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
        target: `${recordingId} ${Math.round(removedS)}s`,
      });
    });
    committed = true;
  } catch (err) {
    if (!committed) await rm(next, { force: true }).catch(() => {});
    throw err;
  }
  await rm(original, { force: true });
  for (const ref of droppedPhotos) await rm(providers.storage.resolve(ref), { force: true });
  log.info({ recordingId, removedS: Math.round(removedS) }, "recording trimmed");
  await enqueueAnalyze(ctx, recordingId);
  for (const photoId of redescribe) {
    await ctx.boss.send(
      QUEUES.photo,
      { photoId },
      { singletonKey: `photo:${photoId}:${Date.now()}` },
    );
  }
}

import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import {
  mergeChunkSegments,
  NORMALIZED_MIME,
  normalizeAudio,
  planChunks,
  probeAudio,
  type TimedSegment,
} from "@opennotetaker/audio";
import type { RecordingStatus } from "@opennotetaker/core";
import { schema } from "@opennotetaker/db";
import { and, eq } from "drizzle-orm";
import { QUEUES, singletonKeyFor } from "../queues";
import type { PipelineContext } from "./context";
import { setStatus } from "./status";

const TMP_ROOT = "/tmp/opennotetaker";
const CHUNK_CONCURRENCY = 2;
const OVERLAP_S = 5;

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i] as T);
      }
    }),
  );
  return results;
}

export async function enqueueAnalyze(ctx: PipelineContext, recordingId: string) {
  await ctx.boss.send(
    QUEUES.analyze,
    { recordingId },
    { singletonKey: singletonKeyFor(recordingId, "analyze") },
  );
}

/**
 * Step: stored → transcribing → transcribed. Idempotent: if a transcript for this
 * (recording, provider, model) exists, it only advances the state and enqueues analysis.
 */
export async function transcribeStep(ctx: PipelineContext, recordingId: string) {
  const { db, providers, env, log } = ctx;
  const recording = await db.query.recordings.findFirst({
    where: eq(schema.recordings.id, recordingId),
  });
  if (!recording?.audioRef)
    return log.warn({ recordingId }, "transcribe: recording or audio missing");

  const provider = await providers.transcription();
  const existing = await db.query.transcripts.findFirst({
    where: and(
      eq(schema.transcripts.recordingId, recordingId),
      eq(schema.transcripts.provider, provider.id),
      eq(schema.transcripts.model, provider.model),
    ),
    columns: { id: true },
  });
  const status = recording.status as RecordingStatus;
  if (existing) {
    await setStatus(db, recordingId, status, "transcribed");
    return enqueueAnalyze(ctx, recordingId);
  }

  await setStatus(db, recordingId, status, "transcribing");
  const settings = await db.query.userSettings.findFirst({
    where: eq(schema.userSettings.userId, recording.userId),
  });

  const workDir = path.join(TMP_ROOT, recordingId);
  await mkdir(workDir, { recursive: true });
  try {
    const original = providers.storage.resolve(recording.audioRef);
    const { durationS } = await probeAudio(original, env.FFPROBE_PATH);
    const chunks = planChunks(
      durationS,
      provider.maxDurationS ?? Number.POSITIVE_INFINITY,
      OVERLAP_S,
    );
    const started = Date.now();

    const results = await mapLimit(chunks, CHUNK_CONCURRENCY, async (chunk) => {
      const file = path.join(workDir, `chunk-${chunk.index}.mp3`);
      await normalizeAudio(original, file, {
        ffmpeg: env.FFMPEG_PATH,
        ...(chunks.length > 1 ? { start: chunk.start, duration: chunk.duration } : {}),
      });
      return provider.transcribe(
        { path: file, mime: NORMALIZED_MIME, durationS: chunk.duration },
        {
          diarize: true,
          glossary: settings?.glossary ?? [],
          ...(recording.language ? { language: recording.language } : {}),
        },
      );
    });

    const segments: TimedSegment[] = mergeChunkSegments(
      chunks,
      results.map((r) => r.segments),
      OVERLAP_S,
    );
    const costEur = results.reduce((sum, r) => sum + r.usage.costEur, 0);
    const language = results.find((r) => r.language !== "und")?.language ?? recording.language;

    await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(schema.transcripts)
        .values({
          recordingId,
          provider: provider.id,
          model: provider.model,
          language,
          text: segments.map((s) => s.text).join(" "),
          segments,
        })
        .onConflictDoNothing()
        .returning({ id: schema.transcripts.id });
      // Only bill once: the ledger row is written together with the transcript.
      if (inserted.length > 0) {
        await tx.insert(schema.usageLedger).values({
          userId: recording.userId,
          recordingId,
          provider: provider.id,
          kind: "stt",
          units: durationS,
          unit: "seconds",
          costEur,
        });
      }
      await tx
        .update(schema.recordings)
        .set({ status: "transcribed", durationS, language, errorKind: null, errorMsg: null })
        .where(eq(schema.recordings.id, recordingId));
    });

    log.info(
      { recordingId, chunks: chunks.length, durationS, costEur, ms: Date.now() - started },
      "transcribed",
    );
    await enqueueAnalyze(ctx, recordingId);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

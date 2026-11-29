import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { NORMALIZED_MIME, normalizeAudio, probeAudio } from "@opennotetaker/audio";
import { PipelineError, type RecordingStatus } from "@opennotetaker/core";
import { schema } from "@opennotetaker/db";
import type { TranscriptionProvider } from "@opennotetaker/providers";
import { and, eq } from "drizzle-orm";
import { adminUserIds } from "../backup/admins";
import { QUEUES, singletonKeyFor } from "../queues";
import { nameOwnerByVoice } from "../voice/voiceprint";
import { assertWithinBudget } from "./budget";
import type { PipelineContext } from "./context";
import { setStatus } from "./status";
import {
  type ChunkStore,
  runEngine,
  type SttEngine,
  transcribeRecording,
} from "./stt-orchestrator";

const TMP_ROOT = "/tmp/opennotetaker";

export async function enqueueAnalyze(ctx: PipelineContext, recordingId: string) {
  await ctx.boss.send(
    QUEUES.analyze,
    { recordingId },
    { singletonKey: singletonKeyFor(recordingId, "analyze") },
  );
}

export interface StepMeta {
  /** pg-boss retry count of this job (0 on the first attempt). */
  retryCount?: number;
  /**
   * Manual re-transcription with this provider: replaces the transcript, resets the speaker
   * names (labels may differ) and redoes the analysis on the new text.
   */
  provider?: "mistral" | "elevenlabs";
}

/**
 * Step: stored → transcribing → transcribed. Idempotent: if the recording already has a
 * transcript (from any provider), it only advances the state and enqueues analysis.
 * Provider choice, failover and the one-off quality re-run live in stt-orchestrator.ts; every
 * paid chunk is stored with its ledger row as soon as the call succeeds, so retries never pay
 * twice and the budget cap sees the spend immediately.
 */
export async function transcribeStep(
  ctx: PipelineContext,
  recordingId: string,
  meta: StepMeta = {},
) {
  const { db, providers, env, log } = ctx;
  const recording = await db.query.recordings.findFirst({
    where: eq(schema.recordings.id, recordingId),
  });
  if (!recording?.audioRef)
    return log.warn({ recordingId }, "transcribe: recording or audio missing");

  const plan = await providers.transcriptionPlan();
  const manual = meta.provider
    ? [plan.primary, plan.secondary].find((p) => p?.id === meta.provider)
    : undefined;
  if (meta.provider && !manual) {
    throw new PipelineError("fatal", `${meta.provider} is not configured: add its key in Settings`);
  }

  const existing = await db.query.transcripts.findFirst({
    where: manual
      ? and(
          eq(schema.transcripts.recordingId, recordingId),
          eq(schema.transcripts.provider, manual.id),
          eq(schema.transcripts.model, manual.model),
        )
      : eq(schema.transcripts.recordingId, recordingId),
    columns: { id: true },
  });
  const status = recording.status as RecordingStatus;
  if (existing && !manual) {
    await setStatus(db, recordingId, status, "transcribed");
    return enqueueAnalyze(ctx, recordingId);
  }
  if (existing && manual) {
    // Already have this provider's transcript: make it the newest and re-analyse it.
    await db.transaction(async (tx) => {
      await tx
        .update(schema.transcripts)
        .set({ createdAt: new Date(), route: "manual" })
        .where(eq(schema.transcripts.id, existing.id));
      await tx.delete(schema.analyses).where(eq(schema.analyses.recordingId, recordingId));
      await tx
        .update(schema.recordings)
        .set({ status: "transcribed", speakerNames: {}, errorKind: null, errorMsg: null })
        .where(eq(schema.recordings.id, recordingId));
    });
    await nameOwnerByVoice(ctx, recordingId);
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
    const started = Date.now();

    const engine = (provider: TranscriptionProvider): SttEngine => ({
      id: provider.id,
      model: provider.model,
      ...(provider.maxDurationS ? { maxDurationS: provider.maxDurationS } : {}),
      async transcribeChunk(chunk, single) {
        const file = path.join(workDir, `${provider.id}-${chunk.index}.mp3`);
        await normalizeAudio(original, file, {
          ffmpeg: env.FFMPEG_PATH,
          ...(single ? {} : { start: chunk.start, duration: chunk.duration }),
        });
        const r = await provider.transcribe(
          { path: file, mime: NORMALIZED_MIME, durationS: chunk.duration },
          {
            diarize: true,
            glossary: settings?.glossary ?? [],
            ...(recording.language ? { language: recording.language } : {}),
          },
        );
        await rm(file, { force: true });
        return { segments: r.segments, language: r.language, costEur: r.usage.costEur };
      },
    });

    const T = schema.transcriptChunks;
    const where = (e: SttEngine, c: { start: number; duration: number }) =>
      and(
        eq(T.recordingId, recordingId),
        eq(T.provider, e.id),
        eq(T.model, e.model),
        eq(T.startS, c.start),
        eq(T.durationS, c.duration),
      );
    const store: ChunkStore = {
      async find(e, c) {
        const row = await db.query.transcriptChunks.findFirst({ where: where(e, c) });
        return row
          ? { segments: row.segments, language: row.language ?? "und", costEur: row.costEur }
          : null;
      },
      async save(e, c, r) {
        // Bill exactly once per paid chunk: the ledger row is written with the checkpoint.
        await db.transaction(async (tx) => {
          const inserted = await tx
            .insert(T)
            .values({
              recordingId,
              provider: e.id,
              model: e.model,
              startS: c.start,
              durationS: c.duration,
              language: r.language,
              segments: r.segments,
              costEur: r.costEur,
            })
            .onConflictDoNothing()
            .returning({ id: T.id });
          if (inserted.length > 0) {
            await tx.insert(schema.usageLedger).values({
              userId: recording.userId,
              recordingId,
              provider: e.id,
              kind: "stt",
              units: c.duration,
              unit: "seconds",
              costEur: r.costEur,
            });
          }
        });
      },
    };

    const outcome = manual
      ? await runEngine(engine(manual), durationS, store, "manual")
      : await transcribeRecording({
          mode: plan.mode,
          durationS,
          primary: engine(plan.primary),
          secondary: plan.secondary ? engine(plan.secondary) : null,
          retryCount: meta.retryCount ?? 0,
          store,
          beforeSecondProvider: () => assertWithinBudget(ctx),
          onFailover: async (err, from, to) => {
            log.warn(
              { recordingId, from: from.id, to: to.id, error: (err as Error).message },
              "transcription failover",
            );
            // One alert per provider per day: a rejected key or no credit needs a human.
            const day = new Date().toISOString().slice(0, 10);
            await ctx.boss
              .send(
                QUEUES.adminAlert,
                {
                  userIds: await adminUserIds(db),
                  title: "Transcripción: se ha usado el proveedor de respaldo",
                  body: `${from.id} ha fallado (${(err as Error).message}) y la grabación se ha transcrito con ${to.id}. Revisa la clave o el saldo de ${from.id}.`,
                },
                { singletonKey: `failover:${from.id}:${day}` },
              )
              .catch(() => {});
          },
          onQualityRetry: (defects, from, to) =>
            log.warn({ recordingId, defects, from: from.id, to: to.id }, "transcript redone"),
        });

    const language = outcome.language !== "und" ? outcome.language : recording.language;
    await db.transaction(async (tx) => {
      // No ledger row here: every paid chunk was billed when it was stored.
      await tx
        .insert(schema.transcripts)
        .values({
          recordingId,
          provider: outcome.provider,
          model: outcome.model,
          route: outcome.route,
          language,
          text: outcome.segments.map((s) => s.text).join(" "),
          segments: outcome.segments,
        })
        .onConflictDoNothing();
      await tx.delete(T).where(eq(T.recordingId, recordingId));
      if (manual) {
        // New text: the analysis is redone on it (ticked tasks stay ticked, see analyze.ts) and
        // speaker labels may not match the old ones, so the names the user gave are reset.
        await tx.delete(schema.analyses).where(eq(schema.analyses.recordingId, recordingId));
      }
      await tx
        .update(schema.recordings)
        .set({
          status: "transcribed",
          durationS,
          language,
          errorKind: null,
          errorMsg: null,
          ...(manual ? { speakerNames: {} } : {}),
        })
        .where(eq(schema.recordings.id, recordingId));
    });

    log.info(
      {
        recordingId,
        provider: outcome.provider,
        route: outcome.route,
        durationS,
        ms: Date.now() - started,
      },
      "transcribed",
    );
    // Opt-in: name the owner's speaker by their enrolled voice (never overrides user names).
    await nameOwnerByVoice(ctx, recordingId);
    await enqueueAnalyze(ctx, recordingId);
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

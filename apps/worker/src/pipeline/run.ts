import { UnsupportedAudioError } from "@opennotetaker/audio";
import { PipelineError } from "@opennotetaker/core";
import { budgetExceeded, schema } from "@opennotetaker/db";
import { eq } from "drizzle-orm";
import { enqueueArchive } from "../drive/archive";
import { notifyRecording } from "../notify";
import { nextQuotaReset, type PipelineStep, QUEUES, singletonKeyFor } from "../queues";
import { downloadStep } from "../sources/plaud";
import { analyzeStep } from "./analyze";
import type { PipelineContext } from "./context";
import { markError } from "./status";
import { transcribeStep } from "./transcribe";

const STEPS = { download: downloadStep, transcribe: transcribeStep, analyze: analyzeStep } as const;

/**
 * Runs a step and applies the error policy (CLAUDE.md → Errores):
 * - retryable → rethrow so pg-boss retries with backoff (dead letter → failed)
 * - quota → `quota_blocked`, re-enqueued for when the monthly quota resets
 * - fatal / unsupported audio → `failed`, no retry
 */
/** Throws a quota error when this month's spend already reached the admin's cap. */
export async function assertWithinBudget(ctx: PipelineContext) {
  if (!(await ctx.providers.config())) return; // fixtures: no spend
  const over = await budgetExceeded(ctx.db);
  if (over) {
    throw new PipelineError(
      "quota",
      `Monthly AI budget reached (${over.spent.toFixed(2)} € of ${over.cap.toFixed(2)} €)`,
    );
  }
}

export async function runStep(ctx: PipelineContext, step: PipelineStep, recordingId: string) {
  try {
    // Downloading costs nothing; the cap is checked again before transcribing.
    if (step !== "download") await assertWithinBudget(ctx);
    await STEPS[step](ctx, recordingId);
    if (step === "analyze") await enqueueArchive(ctx, recordingId);
  } catch (err) {
    const kind =
      err instanceof PipelineError
        ? err.kind
        : err instanceof UnsupportedAudioError
          ? "fatal"
          : "retryable";
    const message = err instanceof Error ? err.message : "Unknown error";
    ctx.log.warn({ recordingId, step, kind, error: message }, "step failed");

    if (kind === "retryable") throw err;
    if (kind === "quota") {
      await markError(ctx.db, recordingId, "quota_blocked", "quota", message);
      await ctx.boss.send(
        QUEUES[step],
        { recordingId },
        {
          startAfter: nextQuotaReset(new Date()),
          singletonKey: singletonKeyFor(recordingId, `${step}:quota`),
        },
      );
      return;
    }
    await markError(ctx.db, recordingId, "failed", "fatal", message);
    await notifyRecording(ctx, recordingId, "failed").catch(() => {});
  }
}

/** Called for jobs that exhausted their retries. */
export async function markExhausted(ctx: PipelineContext, recordingId: string) {
  const rec = await ctx.db.query.recordings.findFirst({
    where: eq(schema.recordings.id, recordingId),
    columns: { status: true },
  });
  if (rec && rec.status !== "done") {
    await markError(ctx.db, recordingId, "failed", "retryable", "Gave up after several retries");
    await notifyRecording(ctx, recordingId, "failed").catch(() => {});
  }
}

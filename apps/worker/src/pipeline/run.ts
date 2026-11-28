import { UnsupportedAudioError } from "@opennotetaker/audio";
import { PipelineError } from "@opennotetaker/core";
import { schema } from "@opennotetaker/db";
import { eq, gte, sum } from "drizzle-orm";
import { notifyRecording } from "../notify";
import { nextQuotaReset, type PipelineStep, QUEUES, singletonKeyFor } from "../queues";
import { analyzeStep } from "./analyze";
import type { PipelineContext } from "./context";
import { markError } from "./status";
import { transcribeStep } from "./transcribe";

const STEPS = { transcribe: transcribeStep, analyze: analyzeStep } as const;

/**
 * Runs a step and applies the error policy (CLAUDE.md → Errores):
 * - retryable → rethrow so pg-boss retries with backoff (dead letter → failed)
 * - quota → `quota_blocked`, re-enqueued for when the monthly quota resets
 * - fatal / unsupported audio → `failed`, no retry
 */
/** Throws a quota error when this month's spend already reached the admin's cap. */
export async function assertWithinBudget(ctx: PipelineContext) {
  const config = await ctx.providers.config();
  const cap = config?.monthlyBudgetEur;
  if (cap == null) return;
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [row] = await ctx.db
    .select({ total: sum(schema.usageLedger.costEur) })
    .from(schema.usageLedger)
    .where(gte(schema.usageLedger.createdAt, monthStart));
  const spent = Number(row?.total ?? 0);
  if (spent >= cap) {
    throw new PipelineError(
      "quota",
      `Monthly AI budget reached (${spent.toFixed(2)} € of ${cap.toFixed(2)} €)`,
    );
  }
}

export async function runStep(ctx: PipelineContext, step: PipelineStep, recordingId: string) {
  try {
    await assertWithinBudget(ctx);
    await STEPS[step](ctx, recordingId);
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
        step === "transcribe" ? QUEUES.transcribe : QUEUES.analyze,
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

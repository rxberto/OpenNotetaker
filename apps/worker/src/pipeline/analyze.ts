import { conversationDynamics, speakerStats, type TimedSegment } from "@opennotetaker/audio";
import type { RecordingStatus } from "@opennotetaker/core";
import { schema } from "@opennotetaker/db";
import {
  ANALYSIS_PROMPT_VERSION,
  AnalysisV2,
  analysisSystemPrompt,
  analysisUserMessage,
} from "@opennotetaker/prompts";
import { and, desc, eq } from "drizzle-orm";
import { notifyRecording } from "../notify";
import type { PipelineContext } from "./context";
import { setStatus } from "./status";

/** Keeps only YYYY-MM-DD dates the LLM was sure about; anything else stays as text only. */
export const isoDateOrNull = (v: string | null) =>
  v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;

export const normalizeTask = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Step: transcribed → analyzing → done. Idempotent per (recording, prompt version).
 * Speaker stats are computed locally; the LLM produces AnalysisV2 (validated with Zod).
 */
export async function analyzeStep(ctx: PipelineContext, recordingId: string) {
  const { db, providers, log } = ctx;
  const recording = await db.query.recordings.findFirst({
    where: eq(schema.recordings.id, recordingId),
  });
  if (!recording) return;
  const status = recording.status as RecordingStatus;

  const existing = await db.query.analyses.findFirst({
    where: and(
      eq(schema.analyses.recordingId, recordingId),
      eq(schema.analyses.promptVersion, ANALYSIS_PROMPT_VERSION),
    ),
    columns: { id: true },
  });
  if (existing) {
    await setStatus(db, recordingId, status, "done");
    return;
  }

  const transcript = await db.query.transcripts.findFirst({
    where: eq(schema.transcripts.recordingId, recordingId),
    orderBy: desc(schema.transcripts.createdAt),
  });
  if (!transcript) return log.warn({ recordingId }, "analyze: no transcript yet");

  await setStatus(db, recordingId, status, "analyzing");
  const [user, settings] = await Promise.all([
    db.query.users.findFirst({ where: eq(schema.users.id, recording.userId) }),
    db.query.userSettings.findFirst({ where: eq(schema.userSettings.userId, recording.userId) }),
  ]);

  const segments = transcript.segments as TimedSegment[];
  const durationS = recording.durationS ?? segments.at(-1)?.end ?? 0;
  const stats = {
    ...speakerStats(segments, durationS),
    dynamics: conversationDynamics(
      segments,
      recording.language ?? settings?.analysisLanguage ?? "es",
    ),
  };
  const analysisInput = {
    segments,
    recordedAt: recording.recordedAt ?? recording.createdAt,
    durationS,
    timezone: user?.timezone ?? ctx.env.DEFAULT_TIMEZONE,
    analysisLanguage: settings?.analysisLanguage ?? "es",
    contextProfile: settings?.contextProfile ?? "",
    persona: settings?.persona ?? null,
    useCases: settings?.useCases ?? [],
    glossary: settings?.glossary ?? [],
  };

  const llm = await providers.llm();
  const started = Date.now();
  const { data, usage } = await llm.generateStructured(
    AnalysisV2,
    [
      { role: "system", content: analysisSystemPrompt(analysisInput) },
      { role: "user", content: analysisUserMessage(analysisInput) },
    ],
    {},
  );

  await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(schema.analyses)
      .values({
        recordingId,
        model: llm.model,
        promptVersion: ANALYSIS_PROMPT_VERSION,
        data,
        speakerStats: stats,
      })
      .onConflictDoNothing()
      .returning({ id: schema.analyses.id });
    if (inserted.length === 0) return;

    await tx.insert(schema.usageLedger).values({
      userId: recording.userId,
      recordingId,
      provider: llm.id,
      kind: "llm",
      units: usage.units,
      unit: usage.unit,
      costEur: usage.costEur,
    });

    // Action items are re-derived from the newest analysis; ones the user already ticked
    // off stay done when the re-analysis produces the same task.
    const previous = await tx
      .select({ text: schema.actionItems.text, status: schema.actionItems.status })
      .from(schema.actionItems)
      .where(eq(schema.actionItems.recordingId, recordingId));
    const done = new Set(
      previous.filter((p) => p.status === "done").map((p) => normalizeTask(p.text)),
    );
    await tx.delete(schema.actionItems).where(eq(schema.actionItems.recordingId, recordingId));
    if (data.action_items.length > 0) {
      await tx.insert(schema.actionItems).values(
        data.action_items.map((a) => ({
          recordingId,
          text: a.text,
          owner: a.owner,
          dueDate: isoDateOrNull(a.due),
          status: done.has(normalizeTask(a.text)) ? ("done" as const) : ("open" as const),
        })),
      );
    }

    for (const s of data.speaker_map) {
      await tx
        .insert(schema.speakers)
        .values({ recordingId, label: s.label, displayName: s.suggested_name })
        .onConflictDoNothing();
    }

    await tx
      .update(schema.recordings)
      .set({
        status: "done",
        title: recording.title ?? data.title,
        language: recording.language ?? data.language,
        errorKind: null,
        errorMsg: null,
      })
      .where(eq(schema.recordings.id, recordingId));
  });

  log.info({ recordingId, costEur: usage.costEur, ms: Date.now() - started }, "analyzed");
  await notifyRecording(ctx, recordingId, "done").catch((err: Error) =>
    log.warn({ recordingId, error: err.message }, "notify failed"),
  );
}

import { createHash } from "node:crypto";
import path from "node:path";
import type { SpeakerStats, TimedSegment } from "@opennotetaker/audio";
import { schema } from "@opennotetaker/db";
import type { StoredAnalysis } from "@opennotetaker/prompts";
import { DriveError } from "@opennotetaker/providers";
import {
  buildPdfData,
  type ReportSource,
  recordingMarkdown,
  renderRecordingPdf,
  reportLabels,
  slugify,
} from "@opennotetaker/report";
import { and, asc, desc, eq } from "drizzle-orm";
import type { PipelineContext } from "../pipeline/context";
import { QUEUES, singletonKeyFor } from "../queues";
import { DriveUnavailableError, driveFor } from "./client";

/** Bump when the archived files' layout or content changes, so the next run refreshes them. */
const ARCHIVE_VERSION = "1";
export const ROOT_FOLDER = "OpenNotetaker";

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

/** YYYY-MM-DD in the user's time zone (a meeting at 00:30 in Madrid belongs to that day). */
export function localDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

/** "2026-11-29 – Reunión con Acme" */
export const archiveFolderName = (date: string, title: string) => `${date} – ${title}`;

/** Enqueued after every finished analysis; the job itself checks whether archiving is on. */
export async function enqueueArchive(ctx: PipelineContext, recordingId: string) {
  await ctx.boss.send(
    QUEUES.archive,
    { recordingId },
    { singletonKey: singletonKeyFor(recordingId, "archive") },
  );
}

async function loadSource(ctx: PipelineContext, recordingId: string) {
  const { db } = ctx;
  const rec = await db.query.recordings.findFirst({
    where: eq(schema.recordings.id, recordingId),
  });
  if (rec?.status !== "done") return null;
  const [transcript, analysis, tasks] = await Promise.all([
    db.query.transcripts.findFirst({
      where: eq(schema.transcripts.recordingId, recordingId),
      orderBy: desc(schema.transcripts.createdAt),
      columns: { segments: true },
    }),
    db.query.analyses.findFirst({
      where: eq(schema.analyses.recordingId, recordingId),
      orderBy: desc(schema.analyses.createdAt),
      columns: { data: true, speakerStats: true },
    }),
    db.query.actionItems.findMany({
      where: eq(schema.actionItems.recordingId, recordingId),
      orderBy: asc(schema.actionItems.createdAt),
    }),
  ]);
  const a = (analysis?.data ?? null) as StoredAnalysis | null;
  const source: ReportSource = {
    title: rec.title ?? a?.title ?? "Grabación",
    recordedAt: rec.recordedAt ?? rec.createdAt,
    durationS: rec.durationS,
    language: rec.language,
    analysis: a,
    stats: (analysis?.speakerStats ?? null) as SpeakerStats | null,
    segments: (transcript?.segments ?? []) as TimedSegment[],
    speakerNames: rec.speakerNames,
    tasks: tasks.map((t) => ({
      text: t.text,
      owner: t.owner,
      dueDate: t.dueDate,
      done: t.status === "done",
    })),
  };
  return { rec, source };
}

/**
 * Copies a finished recording to the user's Drive:
 *   OpenNotetaker/AAAA-MM-DD – Título/{audio.ext, título.md, título.pdf}
 * Idempotent: folders and files are found by their appProperties key (never by name), content
 * that didn't change is not uploaded again, a renamed recording renames its folder. Changed files
 * (a stretch removed, a re-analysis) replace the old ones, which go to the Drive trash, so no old
 * version stays in the file's history. Failures never touch the recording's status.
 */
export async function archiveRecording(ctx: PipelineContext, recordingId: string) {
  const { db, log, env } = ctx;
  const loaded = await loadSource(ctx, recordingId);
  if (!loaded) return;
  const { rec, source } = loaded;
  const settings = await db.query.userSettings.findFirst({
    where: eq(schema.userSettings.userId, rec.userId),
    columns: { archiveToDrive: true, locale: true },
  });
  if (!settings?.archiveToDrive) return;

  let drive: Awaited<ReturnType<typeof driveFor>>;
  try {
    drive = await driveFor(ctx, rec.userId);
  } catch (err) {
    if (err instanceof DriveUnavailableError) {
      log.info({ recordingId, reason: err.reason }, "archive skipped");
      return;
    }
    throw err;
  }

  const started = Date.now();
  try {
    const tz = env.DEFAULT_TIMEZONE;
    const root = await drive.ensureFolder(ROOT_FOLDER, "root");
    const folder = await drive.ensureFolder(
      archiveFolderName(localDate(source.recordedAt, tz), source.title),
      `rec:${rec.id}`,
      root,
    );
    const base = slugify(source.title) || "grabacion";
    const results: string[] = [];

    if (rec.audioRef && rec.audioBytes) {
      const ext = path.extname(rec.audioRef).replace(/[^.a-z0-9]/gi, "") || ".audio";
      const r = await drive.upsertFile({
        name: `audio${ext}`,
        key: `rec:${rec.id}:audio`,
        replace: true,
        parentId: folder,
        mime: rec.audioMime ?? "application/octet-stream",
        data: await ctx.providers.storage.get(rec.audioRef),
        size: rec.audioBytes,
        sha256: rec.audioSha256 ?? undefined,
      });
      results.push(r.action);
    }

    const locale = settings.locale;
    const markdown = Buffer.from(recordingMarkdown(source, { timeZone: tz, locale }), "utf8");
    const mdResult = await drive.upsertFile({
      name: `${base}.md`,
      key: `rec:${rec.id}:md`,
      replace: true,
      parentId: folder,
      mime: "text/markdown",
      data: markdown,
      size: markdown.length,
      sha256: sha256(markdown),
    });
    results.push(mdResult.action);

    // The PDF embeds its generation date, so its hash is taken from the inputs instead:
    // a retry with the same data skips the upload.
    const pdfData = buildPdfData(source, { timeZone: tz, locale });
    const pdfKey = sha256(
      JSON.stringify({ ...pdfData, generatedAt: "", locale, v: ARCHIVE_VERSION }),
    );
    const existingPdf = await drive.findByKey(`rec:${rec.id}:pdf`, folder);
    if (existingPdf?.appProperties?.ontSha === pdfKey) {
      results.push("unchanged");
    } else {
      const pdf = await renderRecordingPdf(pdfData, reportLabels(locale).pdf);
      const r = await drive.upsertFile({
        name: `${base}.pdf`,
        key: `rec:${rec.id}:pdf`,
        replace: true,
        parentId: folder,
        mime: "application/pdf",
        data: pdf,
        size: pdf.length,
        sha256: pdfKey,
      });
      results.push(r.action);
    }

    const now = new Date();
    await db
      .update(schema.recordings)
      .set({ archivedAt: now })
      .where(eq(schema.recordings.id, rec.id));
    await db
      .update(schema.integrations)
      .set({ lastSyncAt: now, status: "active" })
      .where(
        and(eq(schema.integrations.userId, rec.userId), eq(schema.integrations.provider, "google")),
      );
    log.info({ recordingId, files: results, ms: Date.now() - started }, "archived to drive");
  } catch (err) {
    if (err instanceof DriveUnavailableError) {
      log.info({ recordingId, reason: err.reason }, "archive skipped");
      return;
    }
    const status = err instanceof DriveError ? err.status : null;
    log.warn({ recordingId, status, error: (err as Error).name }, "archive failed");
    // Network/429/5xx → pg-boss retries with backoff; anything else won't fix itself.
    if (!(err instanceof DriveError) || err.retryable) throw err;
  }
}

/**
 * The recording was deleted in the app: its Drive folder (audio, notes, PDF) goes to the trash,
 * where the user can still restore it for 30 days. Runs whatever the archive setting is now (the
 * folder may come from when it was on); does nothing when Drive isn't connected.
 */
export async function unarchiveRecording(
  ctx: PipelineContext,
  job: { userId: string; recordingId: string },
) {
  let drive: Awaited<ReturnType<typeof driveFor>>;
  try {
    drive = await driveFor(ctx, job.userId);
  } catch (err) {
    if (err instanceof DriveUnavailableError) return;
    throw err;
  }
  try {
    const trashed = await drive.trashByKey(`rec:${job.recordingId}`);
    if (trashed) ctx.log.info({ recordingId: job.recordingId }, "drive folder trashed");
  } catch (err) {
    if (err instanceof DriveUnavailableError) return;
    if (!(err instanceof DriveError) || err.retryable) throw err;
    ctx.log.warn({ recordingId: job.recordingId, status: err.status }, "drive trash failed");
  }
}

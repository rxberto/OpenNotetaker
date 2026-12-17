import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { probeAudio } from "@opennotetaker/audio";
import { PipelineError } from "@opennotetaker/core";
import {
  type IntegrationStatus,
  openIntegrationTokens,
  type StoredTokens,
  schema,
  updateIntegrationTokens,
} from "@opennotetaker/db";
import {
  discoverPlaud,
  needsRefresh,
  PlaudAuthError,
  type PlaudAuthMetadata,
  PlaudSource,
  type RecordingSource,
  refreshPlaudTokens,
} from "@opennotetaker/providers";
import { and, eq, inArray } from "drizzle-orm";
import { notifyUsers } from "../notify";
import type { PipelineContext } from "../pipeline/context";
import { setStatus } from "../pipeline/status";
import { QUEUES, singletonKeyFor } from "../queues";
import { FixturePlaudSource } from "./fixture-plaud";

type IntegrationRow = typeof schema.integrations.$inferSelect;

let metadata: Promise<PlaudAuthMetadata> | null = null;
const plaudMetadata = () => {
  metadata ??= discoverPlaud().catch((err) => {
    metadata = null; // retry discovery next time
    throw err;
  });
  return metadata;
};

/** Valid tokens for a user's Plaud connection, refreshing (and storing the rotation) if needed. */
async function freshTokens(ctx: PipelineContext, row: IntegrationRow): Promise<StoredTokens> {
  const tokens = openIntegrationTokens(row, ctx.env.APP_ENCRYPTION_KEY);
  if (ctx.env.AI_PROVIDERS === "fixtures" || !needsRefresh(tokens)) return tokens;
  const next = await refreshPlaudTokens(await plaudMetadata(), {
    clientId: tokens.clientId,
    refreshToken: tokens.refreshToken,
  });
  const stored = { ...next, clientId: tokens.clientId };
  await updateIntegrationTokens(ctx.db, ctx.env.APP_ENCRYPTION_KEY, row.userId, "plaud", stored);
  return stored;
}

function sourceFor(ctx: PipelineContext, tokens: StoredTokens): RecordingSource {
  return ctx.env.AI_PROVIDERS === "fixtures"
    ? new FixturePlaudSource(ctx.env.FFMPEG_PATH)
    : new PlaudSource(tokens.accessToken);
}

async function setIntegration(
  ctx: PipelineContext,
  row: IntegrationRow,
  status: IntegrationStatus,
  extra: Partial<typeof schema.integrations.$inferInsert> = {},
) {
  await ctx.db
    .update(schema.integrations)
    .set({ status, updatedAt: new Date(), ...extra })
    .where(eq(schema.integrations.id, row.id));
}

/**
 * One sync of one user's Plaud account: new recordings become `discovered` rows (the unique
 * (user, source, external_id) index makes repeats a no-op) and get a download job each. With
 * automatic processing off they are marked `awaitingGenerate`: downloaded, then held.
 */
export async function pollPlaudAccount(ctx: PipelineContext, row: IntegrationRow) {
  const { db, log } = ctx;
  try {
    const tokens = await freshTokens(ctx, row);
    const { items, cursor } = await sourceFor(ctx, tokens).listNew(row.cursor ?? undefined);
    const settings = await db.query.userSettings.findFirst({
      where: eq(schema.userSettings.userId, row.userId),
      columns: { autoProcessPlaud: true },
    });
    const hold = settings?.autoProcessPlaud === false;
    let created = 0;
    for (const item of items) {
      const [rec] = await db
        .insert(schema.recordings)
        .values({
          userId: row.userId,
          source: "plaud",
          externalId: item.externalId,
          title: item.title ?? null,
          recordedAt: item.recordedAt ?? null,
          durationS: item.durationS ?? null,
          status: "discovered",
          awaitingGenerate: hold,
        })
        .onConflictDoNothing()
        .returning({ id: schema.recordings.id });
      if (!rec) continue;
      created++;
      await ctx.boss.send(
        QUEUES.download,
        { recordingId: rec.id },
        { singletonKey: singletonKeyFor(rec.id, "download") },
      );
    }
    await setIntegration(ctx, row, "active", { cursor, lastSyncAt: new Date() });
    log.info({ integrationId: row.id, found: items.length, created, hold }, "plaud sync");
  } catch (err) {
    const reauth = err instanceof PlaudAuthError && err.reauth;
    log.warn(
      { integrationId: row.id, reauth, error: err instanceof Error ? err.message : "unknown" },
      "plaud sync failed",
    );
    if (reauth) {
      if (row.status !== "reauth") {
        await setIntegration(ctx, row, "reauth");
        await notifyUsers(ctx, [row.userId], "plaudReauth").catch(() => {});
      }
      return;
    }
    await setIntegration(ctx, row, "error"); // temporary: the next poll tries again
  }
}

/** Scheduled job: every connected account (or only one user's, for "sync now"). */
export async function pollSources(ctx: PipelineContext, userId?: string) {
  const rows = await ctx.db.query.integrations.findMany({
    where: and(
      eq(schema.integrations.provider, "plaud"),
      inArray(schema.integrations.status, ["active", "error"]),
      ...(userId ? [eq(schema.integrations.userId, userId)] : []),
    ),
  });
  for (const row of rows) await pollPlaudAccount(ctx, row);
}

const MIME: Record<string, [string, string]> = {
  mp3: ["audio/mpeg", "mp3"],
  ogg: ["audio/ogg", "ogg"],
  opus: ["audio/ogg", "ogg"],
  mp4: ["audio/mp4", "m4a"],
  m4a: ["audio/mp4", "m4a"],
  wav: ["audio/wav", "wav"],
  webm: ["audio/webm", "webm"],
  matroska: ["audio/webm", "webm"],
  flac: ["audio/flac", "flac"],
  aac: ["audio/aac", "aac"],
};
function mimeFor(formatName: string): [string, string] {
  const key = Object.keys(MIME).find((k) => formatName.includes(k));
  return key ? (MIME[key] as [string, string]) : ["application/octet-stream", "bin"];
}

/**
 * Step: discovered → downloading → stored. Streams the audio to disk with a size limit and a
 * hash, validates the real format with ffprobe and enqueues transcription (unless the recording
 * waits for the user's "Generate": then it stops at `stored`). If the same audio
 * was already uploaded by hand (e.g. via the iOS Shortcut), that recording is adopted instead
 * of processing (and paying for) it twice.
 */
export async function downloadStep(ctx: PipelineContext, recordingId: string) {
  const { db, env, log, providers } = ctx;
  const rec = await db.query.recordings.findFirst({ where: eq(schema.recordings.id, recordingId) });
  if (rec?.source !== "plaud") return;
  if (rec.audioRef) {
    // Already downloaded (retry after a later failure): just continue the pipeline.
    if (rec.awaitingGenerate) return;
    return void (await ctx.boss.send(
      QUEUES.transcribe,
      { recordingId },
      { singletonKey: singletonKeyFor(recordingId, "transcribe") },
    ));
  }
  const integration = await db.query.integrations.findFirst({
    where: and(
      eq(schema.integrations.userId, rec.userId),
      eq(schema.integrations.provider, "plaud"),
    ),
  });
  if (!integration) throw new PipelineError("fatal", "Plaud is no longer connected");

  await setStatus(db, recordingId, rec.status, "downloading");
  const storage = providers.storage;
  const tmpDir = storage.resolve(`tmp/${randomUUID()}`);
  await mkdir(tmpDir, { recursive: true });
  const tmpFile = path.join(tmpDir, "download");
  try {
    let tokens: StoredTokens;
    try {
      tokens = await freshTokens(ctx, integration);
    } catch (err) {
      if (err instanceof PlaudAuthError && err.reauth)
        throw new PipelineError("fatal", "Plaud sign-in expired");
      throw err;
    }
    const maxBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
    const hash = createHash("sha256");
    let bytes = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        bytes += chunk.length;
        if (bytes > maxBytes)
          return cb(new PipelineError("fatal", "Recording exceeds the size limit"));
        hash.update(chunk);
        cb(null, chunk);
      },
    });
    await pipeline(
      await sourceFor(ctx, tokens).download(rec.externalId),
      meter,
      createWriteStream(tmpFile),
    );

    const probe = await probeAudio(tmpFile, env.FFPROBE_PATH); // throws UnsupportedAudioError → fatal
    const sha256 = hash.digest("hex");
    const duplicate = await db.query.recordings.findFirst({
      where: and(
        eq(schema.recordings.userId, rec.userId),
        eq(schema.recordings.audioSha256, sha256),
      ),
      columns: { id: true },
    });
    if (duplicate) {
      await db.transaction(async (tx) => {
        await tx.delete(schema.recordings).where(eq(schema.recordings.id, recordingId));
        await tx
          .update(schema.recordings)
          .set({ source: "plaud", externalId: rec.externalId })
          .where(eq(schema.recordings.id, duplicate.id));
      });
      log.info({ recordingId, adoptedBy: duplicate.id }, "plaud recording already uploaded");
      return;
    }

    const [mime, ext] = mimeFor(probe.formatName);
    const audioRef = `${rec.userId}/${recordingId}/original.${ext}`;
    const finalPath = storage.resolve(audioRef);
    await mkdir(path.dirname(finalPath), { recursive: true });
    await rename(tmpFile, finalPath);
    await setStatus(db, recordingId, "downloading", "stored", {
      audioRef,
      audioMime: mime,
      audioBytes: bytes,
      audioSha256: sha256,
      storage: "local",
      durationS: probe.durationS,
      recordedAt: rec.recordedAt ?? probe.creationTime ?? new Date(),
    });
    // Re-read: the user may have pressed "Generate" while the audio was downloading.
    const held = await db.query.recordings.findFirst({
      where: eq(schema.recordings.id, recordingId),
      columns: { awaitingGenerate: true },
    });
    if (held?.awaitingGenerate) {
      log.info({ recordingId }, "plaud recording stored, waiting for the user to generate");
      return;
    }
    await ctx.boss.send(
      QUEUES.transcribe,
      { recordingId },
      { singletonKey: singletonKeyFor(recordingId, "transcribe") },
    );
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

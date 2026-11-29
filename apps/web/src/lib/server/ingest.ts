import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { probeAudio, UnsupportedAudioError } from "@opennotetaker/audio";
import { loadWebEnv } from "@opennotetaker/config";
import { schema } from "@opennotetaker/db";
import Busboy from "busboy";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { enqueue } from "./queue";
import { getStorage } from "./storage";

export class IngestError extends Error {
  constructor(
    readonly status: number,
    readonly code: "too_large" | "no_file" | "unsupported" | "bad_request" | "bad_chunk",
  ) {
    super(code);
    this.name = "IngestError";
  }
}

export interface IngestResult {
  recordingId: string;
  duplicate: boolean;
}

/** Container → MIME for playback. ffprobe tells us the real format, not the client. */
function mimeFor(formatName: string): string {
  if (formatName.includes("mp3")) return "audio/mpeg";
  if (formatName.includes("mov") || formatName.includes("mp4") || formatName.includes("m4a"))
    return "audio/mp4";
  if (formatName.includes("ogg")) return "audio/ogg";
  if (formatName.includes("wav")) return "audio/wav";
  if (formatName.includes("webm") || formatName.includes("matroska")) return "audio/webm";
  if (formatName.includes("flac")) return "audio/flac";
  if (formatName.includes("aac")) return "audio/aac";
  if (formatName.includes("aiff")) return "audio/aiff";
  return "application/octet-stream";
}

const extFor = (mime: string) =>
  ({
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "audio/ogg": "ogg",
    "audio/wav": "wav",
    "audio/webm": "webm",
    "audio/flac": "flac",
    "audio/aac": "aac",
    "audio/aiff": "aiff",
  })[mime] ?? "bin";

/**
 * Streams a multipart upload (`file` field, optional `recordedAt` ISO field) to disk while
 * hashing it, enforces the size limit, validates the real format with ffprobe, de-duplicates
 * by SHA-256 and enqueues transcription. Never buffers the whole file in memory.
 */
export async function ingestUpload(
  request: Request,
  userId: string,
  source: "upload" | "api",
): Promise<IngestResult> {
  const env = loadWebEnv();
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.startsWith("multipart/form-data") || !request.body) {
    throw new IngestError(400, "bad_request");
  }
  const maxBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBytes + 1024 * 1024) throw new IngestError(413, "too_large");

  const storage = getStorage();
  const tmpDir = storage.resolve(`tmp/${randomUUID()}`);
  await mkdir(tmpDir, { recursive: true });
  const tmpFile = path.join(tmpDir, "upload");

  try {
    const fields: Record<string, string> = {};
    let fileSeen = false;
    let truncated = false;
    let bytes = 0;
    const hash = createHash("sha256");

    await new Promise<void>((resolve, reject) => {
      const bb = Busboy({
        headers: { "content-type": contentType },
        limits: { files: 1, fileSize: maxBytes, fields: 5, fieldSize: 1024 },
      });
      const writes: Promise<void>[] = [];
      bb.on("field", (name, value) => {
        fields[name] = value;
      });
      bb.on("file", (name, stream) => {
        if (name !== "file" || fileSeen) {
          stream.resume();
          return;
        }
        fileSeen = true;
        stream.on("limit", () => {
          truncated = true;
        });
        const hasher = new Transform({
          transform(chunk: Buffer, _enc, cb) {
            hash.update(chunk);
            bytes += chunk.length;
            cb(null, chunk);
          },
        });
        writes.push(pipeline(stream, hasher, createWriteStream(tmpFile)));
      });
      bb.on("error", reject);
      bb.on("close", () => {
        Promise.all(writes).then(() => resolve(), reject);
      });
      // An upload cut off midway (client gone, proxy timeout) must fail now: otherwise busboy
      // waits forever for the rest of the body and the temp file is never cleaned up.
      const source = Readable.fromWeb(request.body as import("node:stream/web").ReadableStream);
      const abort = () => {
        const err = new IngestError(400, "bad_request");
        source.destroy();
        bb.destroy();
        reject(err);
      };
      source.on("error", abort);
      request.signal?.addEventListener("abort", abort, { once: true });
      source.pipe(bb);
    });

    if (!fileSeen || bytes === 0) throw new IngestError(400, "no_file");
    if (truncated) throw new IngestError(413, "too_large");

    return await finalizeIngest({
      tmpFile,
      sha256: hash.digest("hex"),
      bytes,
      recordedAt: fields.recordedAt,
      userId,
      source,
    });
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Second half of every upload, whatever the transport (one multipart request or chunks):
 * validates the real format with ffprobe, de-duplicates by SHA-256, moves the file into
 * storage and enqueues transcription. The caller owns (and removes) the temp directory.
 */
export async function finalizeIngest(opts: {
  tmpFile: string;
  sha256: string;
  bytes: number;
  recordedAt?: string;
  userId: string;
  source: "upload" | "api";
}): Promise<IngestResult> {
  const env = loadWebEnv();
  const storage = getStorage();
  const { tmpFile, sha256, bytes, userId, source } = opts;
  let probe: Awaited<ReturnType<typeof probeAudio>>;
  try {
    probe = await probeAudio(tmpFile, env.FFPROBE_PATH);
  } catch (err) {
    if (err instanceof UnsupportedAudioError) throw new IngestError(415, "unsupported");
    throw err;
  }

  const db = getDb();
  const existing = await db.query.recordings.findFirst({
    where: and(eq(schema.recordings.userId, userId), eq(schema.recordings.audioSha256, sha256)),
    columns: { id: true },
  });
  if (existing) return { recordingId: existing.id, duplicate: true };

  const recordedAtField = opts.recordedAt ? new Date(opts.recordedAt) : null;
  const recordedAt =
    probe.creationTime ??
    (recordedAtField && !Number.isNaN(recordedAtField.getTime()) && recordedAtField <= new Date()
      ? recordedAtField
      : new Date());

  const mime = mimeFor(probe.formatName);
  const recordingId = randomUUID();
  const audioRef = `${userId}/${recordingId}/original.${extFor(mime)}`;
  const finalPath = storage.resolve(audioRef);
  await mkdir(path.dirname(finalPath), { recursive: true });
  await rename(tmpFile, finalPath);

  const [row] = await db
    .insert(schema.recordings)
    .values({
      id: recordingId,
      userId,
      source,
      externalId: sha256,
      status: "stored",
      recordedAt,
      durationS: probe.durationS,
      audioSha256: sha256,
      audioMime: mime,
      audioBytes: bytes,
      storage: "local",
      audioRef,
    })
    .onConflictDoNothing()
    .returning({ id: schema.recordings.id });
  if (!row) {
    await rm(path.dirname(finalPath), { recursive: true, force: true });
    throw new IngestError(409, "bad_request");
  }

  await enqueue("transcribe", recordingId);
  return { recordingId, duplicate: false };
}

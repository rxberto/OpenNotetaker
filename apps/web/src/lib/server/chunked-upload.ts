import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { loadWebEnv } from "@opennotetaker/config";
import { CHUNK_BYTES, chunkCount, expectedChunkBytes, UPLOAD_ID_RE } from "@/lib/upload-chunks";
import { finalizeIngest, IngestError, type IngestResult } from "./ingest";
import { getStorage } from "./storage";

interface UploadMeta {
  userId: string;
  size: number;
  recordedAt?: string;
  createdAt: string;
}

/** Unfinished uploads are swept after a day. */
const STALE_MS = 24 * 60 * 60 * 1000;

const userDir = (userId: string) => getStorage().resolve(`tmp/chunks/${userId}`);
const uploadDir = (userId: string, uploadId: string) => path.join(userDir(userId), uploadId);
const partFile = (dir: string, index: number) =>
  path.join(dir, `part-${String(index).padStart(5, "0")}`);

async function readMeta(
  userId: string,
  uploadId: string,
): Promise<{ dir: string; meta: UploadMeta }> {
  if (!UPLOAD_ID_RE.test(uploadId)) throw new IngestError(404, "bad_chunk");
  const dir = uploadDir(userId, uploadId);
  try {
    const meta = JSON.parse(await readFile(path.join(dir, "meta.json"), "utf8")) as UploadMeta;
    if (meta.userId !== userId) throw new Error("owner");
    return { dir, meta };
  } catch {
    throw new IngestError(404, "bad_chunk");
  }
}

async function sweepStale(userId: string) {
  const base = userDir(userId);
  const entries = await readdir(base).catch(() => [] as string[]);
  const now = Date.now();
  await Promise.all(
    entries.map(async (name) => {
      const info = await stat(path.join(base, name)).catch(() => null);
      if (info && now - info.mtimeMs > STALE_MS) {
        await rm(path.join(base, name), { recursive: true, force: true });
      }
    }),
  );
}

/** Opens an upload: checks the declared size against the limit and returns its id. */
export async function startChunkedUpload(
  userId: string,
  input: { size?: unknown; recordedAt?: unknown },
): Promise<{ uploadId: string; chunkBytes: number; chunks: number }> {
  const size = Number(input.size);
  if (!Number.isSafeInteger(size) || size <= 0) throw new IngestError(400, "no_file");
  if (size > loadWebEnv().MAX_UPLOAD_MB * 1024 * 1024) throw new IngestError(413, "too_large");
  await sweepStale(userId);
  const uploadId = randomUUID();
  const dir = uploadDir(userId, uploadId);
  await mkdir(dir, { recursive: true });
  const meta: UploadMeta = {
    userId,
    size,
    recordedAt: typeof input.recordedAt === "string" ? input.recordedAt.slice(0, 40) : undefined,
    createdAt: new Date().toISOString(),
  };
  await writeFile(path.join(dir, "meta.json"), JSON.stringify(meta));
  return { uploadId, chunkBytes: CHUNK_BYTES, chunks: chunkCount(size) };
}

/**
 * Stores one piece. Idempotent: re-sending the same index (a retry) replaces it. The body must
 * have exactly the expected length; anything else is rejected and nothing is kept.
 */
export async function putChunk(
  userId: string,
  uploadId: string,
  index: number,
  body: ReadableStream<Uint8Array> | null,
): Promise<void> {
  const { dir, meta } = await readMeta(userId, uploadId);
  const expected = expectedChunkBytes(meta.size, index);
  if (expected === null || !body) throw new IngestError(400, "bad_chunk");
  const tmp = `${partFile(dir, index)}.tmp-${randomUUID()}`;
  let bytes = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      bytes += chunk.length;
      if (bytes > expected) cb(new IngestError(413, "too_large"));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(
      Readable.fromWeb(body as import("node:stream/web").ReadableStream),
      counter,
      createWriteStream(tmp),
    );
    if (bytes !== expected) throw new IngestError(400, "bad_chunk");
    await rename(tmp, partFile(dir, index));
  } catch (err) {
    await rm(tmp, { force: true });
    throw err instanceof IngestError ? err : new IngestError(400, "bad_chunk");
  }
}

/** Joins the pieces in order (hashing on the way), then runs the normal ingest. */
export async function completeChunkedUpload(
  userId: string,
  uploadId: string,
): Promise<IngestResult> {
  const { dir, meta } = await readMeta(userId, uploadId);
  // Missing pieces: keep the upload so the client can send them and complete again.
  const count = chunkCount(meta.size);
  for (let i = 0; i < count; i++) {
    const info = await stat(partFile(dir, i)).catch(() => null);
    if (!info || info.size !== expectedChunkBytes(meta.size, i)) {
      throw new IngestError(400, "bad_chunk");
    }
  }
  try {
    const joined = path.join(dir, "upload");
    const hash = createHash("sha256");
    const out = createWriteStream(joined);
    for (let i = 0; i < count; i++) {
      for await (const chunk of createReadStream(partFile(dir, i))) {
        hash.update(chunk as Buffer);
        if (!out.write(chunk)) await new Promise<void>((r) => out.once("drain", () => r()));
      }
    }
    await new Promise<void>((resolve, reject) =>
      out.end((err?: Error | null) => (err ? reject(err) : resolve())),
    );
    return await finalizeIngest({
      tmpFile: joined,
      sha256: hash.digest("hex"),
      bytes: meta.size,
      recordedAt: meta.recordedAt,
      userId,
      source: "upload",
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

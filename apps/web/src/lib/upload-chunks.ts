/**
 * Chunked uploads: the browser sends big audio files in pieces so they pass through proxies that
 * cap request bodies (e.g. Vercel in front of a self-hosted instance). Pure helpers shared by the
 * client and the server; the server side lives in lib/server/chunked-upload.ts.
 */

/** 8 MiB: comfortably under the limits of common proxies, few requests for an hour of audio. */
export const CHUNK_BYTES = 8 * 1024 * 1024;

export const UPLOAD_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function chunkCount(size: number, chunk = CHUNK_BYTES): number {
  return size > 0 ? Math.ceil(size / chunk) : 0;
}

/** Exact byte length the piece at `index` must have, or null if the index is out of range. */
export function expectedChunkBytes(
  size: number,
  index: number,
  chunk = CHUNK_BYTES,
): number | null {
  const count = chunkCount(size, chunk);
  if (!Number.isInteger(index) || index < 0 || index >= count) return null;
  return index === count - 1 ? size - chunk * (count - 1) : chunk;
}

/** Byte range [start, end) of the piece at `index` in the original file. */
export function chunkRange(size: number, index: number, chunk = CHUNK_BYTES): [number, number] {
  const start = index * chunk;
  return [start, Math.min(start + chunk, size)];
}

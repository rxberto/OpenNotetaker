import "server-only";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { parseRange } from "@/lib/server/range";
import { getStorage } from "@/lib/server/storage";

/** Streams a stored recording with Range support (seek to any minute). */
export async function streamAudio(
  request: Request,
  rec: { audioRef: string; audioMime: string | null },
  extraHeaders: Record<string, string> = {},
) {
  const file = getStorage().resolve(rec.audioRef);
  const { size } = await stat(file);
  const headers: Record<string, string> = {
    "Content-Type": rec.audioMime ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    ...extraHeaders,
  };
  const range = parseRange(request.headers.get("range"), size);
  if (request.headers.get("range") && !range) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  const { start, end } = range ?? { start: 0, end: size - 1 };
  const body = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      ...headers,
      "Content-Length": String(end - start + 1),
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
    },
  });
}

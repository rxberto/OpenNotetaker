import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { schema } from "@opennotetaker/db";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { parseRange } from "@/lib/server/range";
import { currentUserId } from "@/lib/server/session";
import { getStorage } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

/** Streams the owner's audio with Range support (seek to any minute). Never a public URL. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await currentUserId();
  if (!userId) return new Response(null, { status: 401 });
  const { id } = await params;

  const rec = await getDb().query.recordings.findFirst({
    where: and(eq(schema.recordings.id, id), eq(schema.recordings.userId, userId)),
    columns: { audioRef: true, audioMime: true },
  });
  if (!rec?.audioRef) return new Response(null, { status: 404 });

  const file = getStorage().resolve(rec.audioRef);
  const { size } = await stat(file);
  const headers: Record<string, string> = {
    "Content-Type": rec.audioMime ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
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

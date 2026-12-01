import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { schema } from "@opennotetaker/db";
import { and, count, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { sanitizeImage } from "@/lib/image-safe";
import { sendPhotoDescribe } from "@/lib/server/queue";
import { currentUserId } from "@/lib/server/session";
import { getStorage } from "@/lib/server/storage";
import { RateLimiter } from "@/lib/server/tokens";

export const dynamic = "force-dynamic";

/** The app shrinks photos before sending (≈ 0.5 MB); hard cap below the AI's 5 MB per image. */
const MAX_BYTES = 4.5 * 1024 * 1024;
const MAX_PER_RECORDING = 100;
let limiter: RateLimiter | undefined;

/**
 * Adds a photo to the recording's timeline at second `t`. The type comes from the bytes, all
 * metadata is removed before storing, and the worker writes the explanation afterwards.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  limiter ??= new RateLimiter(30, 60_000);
  if (!limiter.allow(userId)) return Response.json({ error: "rate_limited" }, { status: 429 });
  // A body of unknown size would be buffered whole before any check: refuse it.
  const length = Number(request.headers.get("content-length") ?? Number.NaN);
  if (!Number.isFinite(length)) return Response.json({ error: "invalid" }, { status: 411 });
  if (length > MAX_BYTES + 64 * 1024) return Response.json({ error: "too_large" }, { status: 413 });

  const db = getDb();
  const rec = await db.query.recordings.findFirst({
    where: and(eq(schema.recordings.id, id), eq(schema.recordings.userId, userId)),
    columns: { id: true, status: true, durationS: true, audioRef: true },
  });
  if (!rec?.audioRef || rec.status !== "done")
    return Response.json({ error: "not_ready" }, { status: 409 });
  const [n] = await db
    .select({ n: count() })
    .from(schema.photos)
    .where(eq(schema.photos.recordingId, rec.id));
  if ((n?.n ?? 0) >= MAX_PER_RECORDING) return Response.json({ error: "limit" }, { status: 409 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const t = Number(form?.get("t"));
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_BYTES) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  if (!Number.isFinite(t) || t < 0 || t > (rec.durationS ?? 0) + 1) {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  const clean = sanitizeImage(new Uint8Array(await file.arrayBuffer()));
  if (!clean) return Response.json({ error: "unsupported" }, { status: 415 });

  const photoId = randomUUID();
  const ext = clean.mime === "image/png" ? "png" : "jpg";
  const ref = `${rec.audioRef.split("/").slice(0, -1).join("/")}/photos/${photoId}.${ext}`;
  await getStorage().put(ref, Readable.from(Buffer.from(clean.data)), clean.mime);
  await db.insert(schema.photos).values({
    id: photoId,
    recordingId: rec.id,
    userId,
    t: Math.min(t, rec.durationS ?? t),
    ref,
    mime: clean.mime,
    bytes: clean.data.length,
    orientation: clean.orientation,
  });
  await sendPhotoDescribe(photoId);
  return Response.json({ id: photoId }, { status: 201 });
}

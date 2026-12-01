import { readFile } from "node:fs/promises";
import { schema } from "@opennotetaker/db";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/server/session";
import { getStorage } from "@/lib/server/storage";

export const dynamic = "force-dynamic";

/** A photo of the owner's recording (never a public URL). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; photoId: string }> },
) {
  const userId = await currentUserId();
  if (!userId) return new Response(null, { status: 401 });
  const { id, photoId } = await params;
  const uuid = /^[0-9a-f-]{36}$/i;
  if (!uuid.test(id) || !uuid.test(photoId)) return new Response(null, { status: 404 });
  const P = schema.photos;
  const photo = await getDb().query.photos.findFirst({
    where: and(eq(P.id, photoId), eq(P.recordingId, id), eq(P.userId, userId)),
    columns: { ref: true, mime: true },
  });
  if (!photo) return new Response(null, { status: 404 });
  // Photos are small (the app shrinks them before upload): read whole.
  const data = await readFile(getStorage().resolve(photo.ref)).catch(() => null);
  if (!data) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": photo.mime === "image/png" ? "image/png" : "image/jpeg",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
}

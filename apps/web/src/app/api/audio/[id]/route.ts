import { schema } from "@opennotetaker/db";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { streamAudio } from "@/lib/server/audio-stream";
import { currentUserId } from "@/lib/server/session";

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
  return streamAudio(request, { audioRef: rec.audioRef, audioMime: rec.audioMime });
}

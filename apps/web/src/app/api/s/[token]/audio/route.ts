import { schema } from "@opennotetaker/db";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { streamAudio } from "@/lib/server/audio-stream";
import { resolveShare } from "@/lib/server/sharing";
import { RateLimiter } from "@/lib/server/tokens";
import { canViewShare } from "@/lib/sharing";

export const dynamic = "force-dynamic";

let limiter: RateLimiter | undefined;

/**
 * Audio of a shared recording: only if the owner ticked "Audio" and the viewer may open the
 * share (same rule as the page). Unknown links and anything not shared get a plain 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  limiter ??= new RateLimiter(600, 60 * 60 * 1000); // range requests: many per listen
  if (!limiter.allow(token.slice(0, 16))) return new Response(null, { status: 429 });
  const resolved = await resolveShare(token);
  if (!resolved?.parts.audio) return new Response(null, { status: 404 });
  const session = await auth();
  const viewer = { userId: session?.user?.id ?? null, email: session?.user?.email ?? null };
  if (!canViewShare(resolved.share, resolved.people, viewer))
    return new Response(null, { status: 404 });
  const rec = await getDb().query.recordings.findFirst({
    where: eq(schema.recordings.id, resolved.share.recordingId),
    columns: { audioRef: true, audioMime: true },
  });
  if (!rec?.audioRef) return new Response(null, { status: 404 });
  return streamAudio(
    request,
    { audioRef: rec.audioRef, audioMime: rec.audioMime },
    { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  );
}

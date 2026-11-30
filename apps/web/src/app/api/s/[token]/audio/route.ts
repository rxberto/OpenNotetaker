import { loadWebEnv } from "@opennotetaker/config";
import { schema } from "@opennotetaker/db";
import { eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { streamAudio } from "@/lib/server/audio-stream";
import { resolveShare } from "@/lib/server/sharing";
import { RateLimiter } from "@/lib/server/tokens";
import { anonymousVisitorId, canViewShare, clientIp, isShareTokenShape } from "@/lib/sharing";

export const dynamic = "force-dynamic";

let perVisitor: RateLimiter | undefined;

/**
 * Audio of a shared recording: only if the owner ticked "Audio" and the viewer may open the
 * share (same rule as the page, re-checked on every request so revoking is immediate).
 * Unknown links and anything not shared get a plain 404. Limits are per visitor, so one
 * person can't use up the audio for everyone else.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isShareTokenShape(token)) return new Response(null, { status: 404 });
  const resolved = await resolveShare(token);
  if (!resolved?.parts.audio) return new Response(null, { status: 404 });
  const visitor = anonymousVisitorId(
    {
      shareId: resolved.share.id,
      ip: clientIp(request.headers),
      userAgent: request.headers.get("user-agent") ?? "",
    },
    loadWebEnv().APP_ENCRYPTION_KEY,
  );
  perVisitor ??= new RateLimiter(900, 60 * 60 * 1000); // range requests: many per listen
  if (!perVisitor.allow(`${resolved.share.id}:${visitor}`))
    return new Response(null, { status: 429 });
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

import { startChunkedUpload } from "@/lib/server/chunked-upload";
import { ingestErrorResponse } from "@/lib/server/ingest-response";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Starts a chunked upload from the web app: `{ size, recordedAt? }` → `{ uploadId, chunkBytes, chunks }`. */
export async function POST(request: Request) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const input = (await request.json().catch(() => null)) as {
    size?: unknown;
    recordedAt?: unknown;
  } | null;
  try {
    return Response.json(await startChunkedUpload(userId, input ?? {}), { status: 201 });
  } catch (err) {
    return ingestErrorResponse(err);
  }
}

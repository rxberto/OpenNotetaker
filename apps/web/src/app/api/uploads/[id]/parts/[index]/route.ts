import { putChunk } from "@/lib/server/chunked-upload";
import { ingestErrorResponse } from "@/lib/server/ingest-response";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** One piece of a chunked upload (raw bytes). Safe to retry: the same index is replaced. */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string; index: string }> },
) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id, index } = await params;
  if (!/^\d{1,5}$/.test(index)) return Response.json({ error: "bad_request" }, { status: 400 });
  try {
    await putChunk(userId, id, Number(index), request.body);
    return new Response(null, { status: 204 });
  } catch (err) {
    return ingestErrorResponse(err);
  }
}

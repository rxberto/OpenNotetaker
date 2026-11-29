import { completeChunkedUpload } from "@/lib/server/chunked-upload";
import { ingestErrorResponse } from "@/lib/server/ingest-response";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Finishes a chunked upload: joins the pieces and ingests the audio like a normal upload. */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  try {
    const result = await completeChunkedUpload(userId, id);
    return Response.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (err) {
    return ingestErrorResponse(err);
  }
}

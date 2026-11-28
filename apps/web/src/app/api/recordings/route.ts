import { ingestUpload } from "@/lib/server/ingest";
import { ingestErrorResponse } from "@/lib/server/ingest-response";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Upload from the web app (session auth). */
export async function POST(request: Request) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const result = await ingestUpload(request, userId, "upload");
    return Response.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (err) {
    return ingestErrorResponse(err);
  }
}

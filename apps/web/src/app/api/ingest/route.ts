import { loadWebEnv } from "@opennotetaker/config";
import { schema } from "@opennotetaker/db";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { ingestUpload } from "@/lib/server/ingest";
import { ingestErrorResponse } from "@/lib/server/ingest-response";
import { bearerToken, hashToken, RateLimiter } from "@/lib/server/tokens";

export const dynamic = "force-dynamic";

let limiter: RateLimiter | undefined;

/**
 * Upload with a per-user ingest token (iOS Shortcut, scripts):
 *   curl -H "Authorization: Bearer ont_…" -F file=@meeting.m4a https://notes.example.com/api/ingest
 */
export async function POST(request: Request) {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });

  const db = getDb();
  const row = await db.query.ingestTokens.findFirst({
    where: and(
      eq(schema.ingestTokens.tokenHash, hashToken(token)),
      eq(schema.ingestTokens.scope, "ingest"),
      isNull(schema.ingestTokens.revokedAt),
    ),
  });
  if (!row) return Response.json({ error: "unauthorized" }, { status: 401 });

  limiter ??= new RateLimiter(loadWebEnv().INGEST_RATE_LIMIT_PER_HOUR);
  if (!limiter.allow(row.id)) {
    return Response.json(
      { error: "rate_limited" },
      { status: 429, headers: { "Retry-After": "3600" } },
    );
  }

  await db
    .update(schema.ingestTokens)
    .set({ lastUsedAt: new Date() })
    .where(eq(schema.ingestTokens.id, row.id));

  try {
    const result = await ingestUpload(request, row.userId, "api");
    return Response.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (err) {
    return ingestErrorResponse(err);
  }
}

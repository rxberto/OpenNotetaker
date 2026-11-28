import { schema } from "@opennotetaker/db";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

const Subscription = z.object({
  endpoint: z.url().max(2048),
  keys: z.object({ p256dh: z.string().min(1).max(512), auth: z.string().min(1).max(256) }),
});

export async function POST(request: Request) {
  const userId = await currentUserId();
  if (!userId) return new Response(null, { status: 401 });
  const parsed = Subscription.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  const { endpoint, keys } = parsed.data;
  await getDb()
    .insert(schema.pushSubscriptions)
    .values({ userId, endpoint, keys })
    .onConflictDoUpdate({ target: schema.pushSubscriptions.endpoint, set: { userId, keys } });
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  const userId = await currentUserId();
  if (!userId) return new Response(null, { status: 401 });
  const parsed = z.object({ endpoint: z.url() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  await getDb()
    .delete(schema.pushSubscriptions)
    .where(
      and(
        eq(schema.pushSubscriptions.endpoint, parsed.data.endpoint),
        eq(schema.pushSubscriptions.userId, userId),
      ),
    );
  return new Response(null, { status: 204 });
}

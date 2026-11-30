"use server";

import { loadWebEnv } from "@opennotetaker/config";
import { headers } from "next/headers";
import { auth } from "@/auth";
import { recordShareView, resolveShare } from "@/lib/server/sharing";
import { RateLimiter } from "@/lib/server/tokens";
import { anonymousVisitorId, canViewShare, clientIp, isShareTokenShape } from "@/lib/sharing";

let perVisitor: RateLimiter | undefined;
let perLink: RateLimiter | undefined;

/**
 * Logs that the shared page was opened (the owner sees who and how many times). Signed-in
 * viewers are logged by email; anonymous ones by a daily-rotating keyed hash (no cookie, no IP
 * stored). The owner's own visits don't count; reloads within 30 minutes don't either.
 */
export async function logShareView(token: unknown): Promise<void> {
  if (typeof token !== "string" || !isShareTokenShape(token)) return;
  const resolved = await resolveShare(token);
  if (!resolved) return;
  const h = await headers();
  const visitor = anonymousVisitorId(
    { shareId: resolved.share.id, ip: clientIp(h), userAgent: h.get("user-agent") ?? "" },
    loadWebEnv().APP_ENCRYPTION_KEY,
  );
  perVisitor ??= new RateLimiter(30, 60 * 60 * 1000);
  perLink ??= new RateLimiter(1000, 60 * 60 * 1000);
  if (!perVisitor.allow(`${resolved.share.id}:${visitor}`) || !perLink.allow(resolved.share.id))
    return;
  const session = await auth();
  const viewer = { userId: session?.user?.id ?? null, email: session?.user?.email ?? null };
  if (!canViewShare(resolved.share, resolved.people, viewer)) return;
  if (viewer.userId === resolved.share.userId) return;
  await recordShareView(
    resolved.share.id,
    viewer.email ? viewer.email.toLowerCase() : null,
    visitor,
  );
}

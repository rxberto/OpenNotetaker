"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { recordShareView, resolveShare } from "@/lib/server/sharing";
import { RateLimiter } from "@/lib/server/tokens";
import { canViewShare } from "@/lib/sharing";

const VISITOR_COOKIE = "ont_visitor";
let limiter: RateLimiter | undefined;

/**
 * Logs that the shared page was opened (the owner sees who and how many times). Signed-in
 * viewers are logged by email; anonymous ones by a random id kept in a first-party cookie.
 * No IP or browser details are stored.
 */
export async function logShareView(token: string): Promise<void> {
  limiter ??= new RateLimiter(120, 60 * 60 * 1000);
  if (!limiter.allow(token.slice(0, 16))) return;
  const resolved = await resolveShare(token);
  if (!resolved) return;
  const session = await auth();
  const viewer = { userId: session?.user?.id ?? null, email: session?.user?.email ?? null };
  if (!canViewShare(resolved.share, resolved.people, viewer)) return;
  if (viewer.userId === resolved.share.userId) return; // the owner's own visits don't count
  const jar = await cookies();
  let visitor = jar.get(VISITOR_COOKIE)?.value;
  if (!visitor || !/^[0-9a-f-]{36}$/.test(visitor)) {
    visitor = randomUUID();
    jar.set(VISITOR_COOKIE, visitor, {
      httpOnly: true,
      sameSite: "lax",
      secure: (process.env.AUTH_URL ?? "").startsWith("https://"),
      path: "/s",
      maxAge: 365 * 24 * 60 * 60,
    });
  }
  await recordShareView(
    resolved.share.id,
    viewer.email ? viewer.email.toLowerCase() : null,
    visitor,
  );
}

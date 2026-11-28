import { buildIcs } from "@/lib/calendar";
import { calendarItems, userForFeedToken } from "@/lib/server/calendar";
import { RateLimiter } from "@/lib/server/tokens";

export const dynamic = "force-dynamic";

let limiter: RateLimiter | undefined;

/**
 * Private, read-only calendar subscription (webcal) with the user's deadlines and dated tasks.
 * The secret token in the URL is the only credential (calendar apps can't sign in); it can be
 * rotated or revoked from Settings. Unknown tokens get a plain 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = raw.replace(/\.ics$/, "");
  limiter ??= new RateLimiter(60, 60 * 60 * 1000);
  if (!limiter.allow(token.slice(0, 16))) return new Response("Too many requests", { status: 429 });
  const userId = await userForFeedToken(token);
  if (!userId) return new Response("Not found", { status: 404 });
  const origin = (process.env.AUTH_URL ?? new URL(request.url).origin).replace(/\/$/, "");
  const ics = buildIcs(await calendarItems(userId, origin), {
    name: "OpenNotetaker · Plazos",
    refreshHours: 6,
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="opennotetaker.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

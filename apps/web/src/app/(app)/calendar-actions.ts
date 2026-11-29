"use server";

import { headers } from "next/headers";
import { addToGoogleCalendar, CalendarAddError } from "@/lib/server/google-calendar";
import { currentUserId } from "@/lib/server/session";
import { RateLimiter } from "@/lib/server/tokens";

let limiter: RateLimiter | undefined;

/**
 * Adds ONE task/deadline to the user's "OpenNotetaker" Google calendar. Only called from the
 * confirmation dialog; the server rebuilds the event from the user's data (uid only from client).
 */
export async function confirmAddToGoogleCalendar(uid: string) {
  const userId = await currentUserId();
  if (!userId) return { ok: false as const, code: "not_connected" as const };
  if (typeof uid !== "string" || uid.length > 120) {
    return { ok: false as const, code: "not_found" as const };
  }
  limiter ??= new RateLimiter(30, 60_000);
  if (!limiter.allow(userId)) return { ok: false as const, code: "slow_down" as const };
  const h = await headers();
  const origin =
    process.env.AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  try {
    const r = await addToGoogleCalendar(userId, uid, origin.replace(/\/$/, ""));
    return { ok: true as const, link: r.htmlLink, action: r.action };
  } catch (err) {
    return {
      ok: false as const,
      code: err instanceof CalendarAddError ? err.code : ("failed" as const),
    };
  }
}

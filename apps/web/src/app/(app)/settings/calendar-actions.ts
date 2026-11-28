"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { revokeCalendarFeed, rotateCalendarFeed } from "@/lib/server/calendar";
import { currentUserId } from "@/lib/server/session";

async function requireUser() {
  const userId = await currentUserId();
  if (!userId) throw new Error("unauthorized");
  return userId;
}

/** Creates (or replaces) the private subscription URL; returned once, never stored in clear. */
export async function createCalendarFeed(): Promise<{ https: string; webcal: string }> {
  const userId = await requireUser();
  const token = await rotateCalendarFeed(userId);
  const h = await headers();
  const origin = (
    process.env.AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`
  ).replace(/\/$/, "");
  const https = `${origin}/api/calendar/${token}.ics`;
  revalidatePath("/settings");
  return { https, webcal: https.replace(/^https?:\/\//, "webcal://") };
}

export async function disableCalendarFeed() {
  const userId = await requireUser();
  await revokeCalendarFeed(userId);
  revalidatePath("/settings");
}

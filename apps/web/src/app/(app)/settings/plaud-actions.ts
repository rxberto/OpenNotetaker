"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  beginPlaudConnect,
  disconnectPlaud,
  IMPORT_SINCE,
  type ImportSince,
} from "@/lib/server/plaud";
import { sendPoll } from "@/lib/server/queue";
import { currentUserId } from "@/lib/server/session";
import { RateLimiter } from "@/lib/server/tokens";

let limiter: RateLimiter | undefined;

async function requireUser() {
  const userId = await currentUserId();
  if (!userId) throw new Error("unauthorized");
  return userId;
}

/** "Connect Plaud": sends the browser to Plaud's sign-in (or connects the demo account offline). */
export async function connectPlaud(formData: FormData) {
  const userId = await requireUser();
  const raw = String(formData.get("since") ?? "new");
  const since: ImportSince = (IMPORT_SINCE as readonly string[]).includes(raw)
    ? (raw as ImportSince)
    : "new";
  redirect(await beginPlaudConnect(userId, since));
}

export async function syncPlaudNow() {
  const userId = await requireUser();
  limiter ??= new RateLimiter(6, 60_000);
  if (!limiter.allow(userId)) return { ok: false as const };
  await sendPoll(userId);
  return { ok: true as const };
}

export async function removePlaud() {
  const userId = await requireUser();
  await disconnectPlaud(userId);
  revalidatePath("/settings");
}

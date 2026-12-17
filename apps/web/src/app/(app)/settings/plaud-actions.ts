"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  beginPlaudConnect,
  disconnectPlaud,
  IMPORT_SINCE,
  type ImportSince,
  setPlaudAutoProcess,
} from "@/lib/server/plaud";
import { sendPoll } from "@/lib/server/queue";
import { currentUserId } from "@/lib/server/session";
import { RateLimiter } from "@/lib/server/tokens";

let limiter: RateLimiter | undefined;
/** Settings changes write to the append-only audit log: keep them human-paced. */
let settingsLimiter: RateLimiter | undefined;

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

/** Settings → Plaud → "Process automatically" (on by default). */
export async function toggleAutoProcess(on: boolean) {
  const userId = await requireUser();
  settingsLimiter ??= new RateLimiter(20, 60_000);
  if (!settingsLimiter.allow(userId)) throw new Error("rate_limited");
  await setPlaudAutoProcess(userId, on === true);
  revalidatePath("/settings");
}

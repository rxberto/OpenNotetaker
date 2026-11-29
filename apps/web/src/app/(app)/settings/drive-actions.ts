"use server";

import type { GoogleService } from "@opennotetaker/providers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  archiveBacklog,
  beginGoogleConnect,
  disconnectGoogle,
  setArchiveToDrive,
} from "@/lib/server/google";
import { RateLimiter } from "@/lib/server/tokens";

let limiter: RateLimiter | undefined;
/** Settings changes write to the append-only audit log: keep them human-paced. */
let settingsLimiter: RateLimiter | undefined;

async function requireUser() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new Error("unauthorized");
  settingsLimiter ??= new RateLimiter(20, 60_000);
  if (!settingsLimiter.allow(userId)) throw new Error("rate_limited");
  return { userId, email: session.user?.email ?? null };
}

const service = (v: unknown): GoogleService => (v === "calendar" ? "calendar" : "drive");

/** "Connect Google Drive/Calendar": sends the browser to Google's consent for that service. */
export async function connectGoogle(formData: FormData) {
  const { userId, email } = await requireUser();
  redirect(await beginGoogleConnect(userId, service(formData.get("service")), email));
}

export async function removeGoogle(which: GoogleService) {
  const { userId } = await requireUser();
  await disconnectGoogle(userId, service(which));
  revalidatePath("/settings");
}

export async function toggleArchive(on: boolean) {
  const { userId } = await requireUser();
  await setArchiveToDrive(userId, on === true);
  revalidatePath("/settings");
}

export async function archiveExisting() {
  const { userId } = await requireUser();
  limiter ??= new RateLimiter(3, 60_000);
  if (!limiter.allow(userId)) return { ok: false as const, count: 0 };
  return { ok: true as const, count: await archiveBacklog(userId) };
}

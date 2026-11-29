"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  archiveBacklog,
  beginGoogleConnect,
  disconnectGoogle,
  setArchiveToDrive,
} from "@/lib/server/google-drive";
import { RateLimiter } from "@/lib/server/tokens";

let limiter: RateLimiter | undefined;

async function requireUser() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new Error("unauthorized");
  return { userId, email: session.user?.email ?? null };
}

/** "Connect Google Drive": sends the browser to Google's consent screen (drive.file only). */
export async function connectDrive() {
  const { userId, email } = await requireUser();
  redirect(await beginGoogleConnect(userId, email));
}

export async function removeDrive() {
  const { userId } = await requireUser();
  await disconnectGoogle(userId);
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

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { beginGoogleConnect, disconnectGoogle } from "@/lib/server/google-drive";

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

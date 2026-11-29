"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/server/admin";
import { setBackupToDrive } from "@/lib/server/backups";
import { sendBackup } from "@/lib/server/queue";
import { RateLimiter } from "@/lib/server/tokens";

let limiter: RateLimiter | undefined;

export async function toggleBackupToDrive(on: boolean) {
  const { userId } = await requireAdmin();
  await setBackupToDrive(userId, on === true);
  revalidatePath("/settings");
}

export async function backupNow() {
  const { userId } = await requireAdmin();
  limiter ??= new RateLimiter(2, 10 * 60_000);
  if (!limiter.allow(userId)) return { ok: false as const };
  await sendBackup();
  return { ok: true as const };
}

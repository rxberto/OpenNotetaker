import "server-only";
import { schema } from "@opennotetaker/db";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";

export async function listBackupRuns(limit = 5) {
  return getDb().query.backupRuns.findMany({
    orderBy: desc(schema.backupRuns.finishedAt),
    limit,
    columns: { id: true, name: true, status: true, bytes: true, drive: true, finishedAt: true },
  });
}

/** Admin toggle: also upload the nightly backup to this admin's Drive (old copies → trash). */
export async function setBackupToDrive(userId: string, on: boolean) {
  const db = getDb();
  if ((await getBackupToDrive(userId)) === on) return; // no change, no audit row
  await db
    .insert(schema.userSettings)
    .values({ userId, backupToDrive: on })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { backupToDrive: on } });
  await db
    .insert(schema.auditLog)
    .values({ userId, action: on ? "backup.drive.enabled" : "backup.drive.disabled" });
}

export async function getBackupToDrive(userId: string) {
  const row = await getDb().query.userSettings.findFirst({
    where: eq(schema.userSettings.userId, userId),
    columns: { backupToDrive: true },
  });
  return row?.backupToDrive ?? false;
}

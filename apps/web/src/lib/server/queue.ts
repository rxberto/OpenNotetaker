import "server-only";
import { loadBaseEnv } from "@opennotetaker/config";
import { PgBoss } from "pg-boss";

/** Queue names shared with apps/worker/src/queues.ts. */
export const QUEUES = {
  download: "pipeline.download",
  transcribe: "pipeline.transcribe",
  analyze: "pipeline.analyze",
} as const;
export const ADMIN_ALERT_QUEUE = "system.admin_alert";
export const POLL_QUEUE = "sources.poll";
export const ARCHIVE_QUEUE = "drive.archive";
export const BACKUP_QUEUE = "system.backup";
export const BILLING_QUEUE = "system.billing";

let boss: Promise<PgBoss> | undefined;

/** Send-only pg-boss client: no maintenance, no schema migration (the worker owns both). */
function getBoss(): Promise<PgBoss> {
  boss ??= (async () => {
    const b = new PgBoss({
      connectionString: loadBaseEnv().DATABASE_URL,
      schema: "pgboss",
      supervise: false,
      schedule: false,
      migrate: false,
      max: 2,
    });
    b.on("error", () => {});
    return b.start();
  })();
  return boss;
}

export async function enqueue(
  queue: keyof typeof QUEUES,
  recordingId: string,
  key: string = queue,
) {
  const b = await getBoss();
  await b.send(QUEUES[queue], { recordingId }, { singletonKey: `${recordingId}:${key}` });
}

/** Security alert pushed to every admin's devices (handled by the worker). */
export async function sendAdminAlert(userIds: string[], title: string, body: string) {
  if (userIds.length === 0) return;
  const b = await getBoss();
  await b.send(ADMIN_ALERT_QUEUE, { userIds, title, body });
}

/** "Sync now" for one user's connected sources (one pending job per user at most). */
export async function sendPoll(userId: string) {
  const b = await getBoss();
  await b.send(POLL_QUEUE, { userId }, { singletonKey: `poll:${userId}` });
}

/** Copies finished recordings to the user's Drive (the worker re-checks the setting). */
export async function sendArchive(recordingIds: string[]) {
  const b = await getBoss();
  for (const recordingId of recordingIds) {
    await b.send(ARCHIVE_QUEUE, { recordingId }, { singletonKey: `${recordingId}:archive` });
  }
}

/** "Back up now" (admins). One pending backup at most. */
export async function sendBackup() {
  const b = await getBoss();
  await b.send(BACKUP_QUEUE, {}, { singletonKey: "backup:manual" });
}

/** "Sync now" for the real spend (ECB rate + billed Claude spend). One pending job at most. */
export async function sendBillingSync() {
  const b = await getBoss();
  await b.send(BILLING_QUEUE, {}, { singletonKey: "billing:manual" });
}

/** Manual re-transcription with a given provider (one pending job per recording+provider). */
export async function sendRetranscribe(recordingId: string, provider: "mistral" | "elevenlabs") {
  const b = await getBoss();
  await b.send(
    QUEUES.transcribe,
    { recordingId, provider },
    { singletonKey: `${recordingId}:transcribe:manual:${provider}` },
  );
}

/** "This speaker is me": the worker computes the user's own voiceprint (opt-in, biometric). */
export async function sendVoiceEnroll(userId: string, recordingId: string, label: string) {
  const b = await getBoss();
  await b.send("voice.enroll", { userId, recordingId, label }, { singletonKey: `voice:${userId}` });
}

/** The worker explains a new photo in the context of what was being said at that minute. */
export async function sendPhotoDescribe(photoId: string) {
  const b = await getBoss();
  await b.send("photo.describe", { photoId }, { singletonKey: `photo:${photoId}` });
}

/** "Edit the recording": stretches to remove and/or one to separate into a new recording. */
export async function sendEdit(
  recordingId: string,
  edit: {
    remove: { start: number; end: number }[];
    extract: { start: number; end: number; title: string | null } | null;
  },
) {
  const b = await getBoss();
  await b.send("pipeline.trim", { recordingId, ...edit });
}

/** A deleted recording: the worker sends its Drive folder to the trash (if Drive is connected). */
export async function sendUnarchive(userId: string, recordingId: string) {
  const b = await getBoss();
  await b.send(
    "drive.unarchive",
    { userId, recordingId },
    { singletonKey: `${recordingId}:unarchive` },
  );
}

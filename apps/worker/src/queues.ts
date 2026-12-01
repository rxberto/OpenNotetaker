/**
 * Queue names. Each pipeline job carries `{ recordingId }` and is sent with
 * `singletonKey = recordingId:step`. On the "standard" queue policy pg-boss does NOT
 * deduplicate by that key, so every step is idempotent on its own and the paid one
 * (transcribe) also takes a per-recording lock (stt_locks).
 */
export const QUEUES = {
  ping: "system.ping",
  /** Checks connected sources (Plaud) for new recordings; scheduled + "sync now". */
  poll: "sources.poll",
  /** Downloads a discovered recording from its source into storage. */
  download: "pipeline.download",
  transcribe: "pipeline.transcribe",
  analyze: "pipeline.analyze",
  /** "Remove a stretch": cuts it out of the audio, transcript and everything derived. */
  trim: "pipeline.trim",
  /** Explains a photo placed on the timeline (vision call). */
  photo: "photo.describe",
  /** Jobs that exhausted their retries land here and mark the recording as failed. */
  failed: "pipeline.failed",
  /** Optional copy of a finished recording to the user's Google Drive. */
  archive: "drive.archive",
  /** A deleted recording: its Drive folder goes to the trash. */
  unarchive: "drive.unarchive",
  /** Nightly encrypted database backup (scheduled + "Back up now"). */
  backup: "system.backup",
  /** Real spend: ECB USD→EUR rate + billed Claude spend (Admin API key); scheduled + "sync now". */
  billing: "system.billing",
  /** "This speaker is me": compute and store the user's own voiceprint (opt-in). */
  voiceEnroll: "voice.enroll",
  /** Security alerts to admins (provider/key changes). */
  adminAlert: "system.admin_alert",
} as const;

export type PipelineStep = "download" | "transcribe" | "analyze";

export interface PipelineJob {
  recordingId: string;
  /** Manual "re-transcribe with this provider" (transcribe step only). */
  provider?: "mistral" | "elevenlabs";
}

export const singletonKeyFor = (recordingId: string, step: string) => `${recordingId}:${step}`;

/** First instant of next month (UTC): when monthly provider quotas typically reset. */
export function nextQuotaReset(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 5));
}

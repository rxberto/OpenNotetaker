/**
 * Queue names. Each pipeline job carries `{ recordingId }` and is sent with
 * `singletonKey = recordingId:step`, so a step is never enqueued twice.
 */
export const QUEUES = {
  ping: "system.ping",
  transcribe: "pipeline.transcribe",
  analyze: "pipeline.analyze",
  /** Jobs that exhausted their retries land here and mark the recording as failed. */
  failed: "pipeline.failed",
  /** Security alerts to admins (provider/key changes). */
  adminAlert: "system.admin_alert",
} as const;

export type PipelineStep = "transcribe" | "analyze";

export interface PipelineJob {
  recordingId: string;
}

export const singletonKeyFor = (recordingId: string, step: string) => `${recordingId}:${step}`;

/** First instant of next month (UTC): when monthly provider quotas typically reset. */
export function nextQuotaReset(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 5));
}

/**
 * Queue names. Pipeline steps (ingest, transcribe, analyze…) arrive in phase 1, each with
 * `singletonKey = recordingId:step` so a step is never enqueued twice.
 */
export const QUEUES = {
  ping: "system.ping",
} as const;

export const singletonKeyFor = (recordingId: string, step: string) => `${recordingId}:${step}`;

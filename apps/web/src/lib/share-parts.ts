/** Client-safe share settings (no Node APIs). */
/** What a shared recording can show. Audio stays off unless the owner turns it on. */
export const SHARE_PARTS = [
  "summary",
  "report",
  "tasks",
  "infographic",
  "transcript",
  "audio",
] as const;
export type SharePart = (typeof SHARE_PARTS)[number];
export type ShareParts = Record<SharePart, boolean>;

export const DEFAULT_SHARE_PARTS: ShareParts = {
  summary: true,
  report: true,
  tasks: true,
  infographic: true,
  transcript: true,
  audio: false,
};

/**
 * Pipeline state machine for a recording (see docs/ARCHITECTURE.md → Pipeline).
 *
 * discovered → downloading → stored → transcribing → transcribed → analyzing → done
 * Any active step can end in `failed`; quota errors park the recording in `quota_blocked`.
 */
export const RECORDING_STATUSES = [
  "discovered",
  "downloading",
  "stored",
  "transcribing",
  "transcribed",
  "analyzing",
  "done",
  "failed",
  "quota_blocked",
] as const;

export type RecordingStatus = (typeof RECORDING_STATUSES)[number];

const HAPPY_PATH: readonly RecordingStatus[] = [
  "discovered",
  "downloading",
  "stored",
  "transcribing",
  "transcribed",
  "analyzing",
  "done",
];

const TRANSITIONS: Readonly<Record<RecordingStatus, readonly RecordingStatus[]>> = {
  discovered: ["downloading", "failed", "quota_blocked"],
  downloading: ["stored", "failed", "quota_blocked"],
  stored: ["transcribing", "failed", "quota_blocked"],
  transcribing: ["transcribed", "failed", "quota_blocked"],
  transcribed: ["analyzing", "failed", "quota_blocked"],
  analyzing: ["done", "failed", "quota_blocked"],
  // Re-analysis with a new prompt version goes back through `analyzing`.
  done: ["analyzing"],
  // Retrying resumes from any step; each step is idempotent and skips finished work.
  failed: ["discovered", "downloading", "stored", "transcribing", "transcribed", "analyzing"],
  quota_blocked: [
    "discovered",
    "downloading",
    "stored",
    "transcribing",
    "transcribed",
    "analyzing",
  ],
};

export function canTransition(from: RecordingStatus, to: RecordingStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: RecordingStatus,
    readonly to: RecordingStatus,
  ) {
    super(`Invalid recording status transition: ${from} → ${to}`);
    this.name = "InvalidTransitionError";
  }
}

export function assertTransition(from: RecordingStatus, to: RecordingStatus): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}

/** Next status on the happy path, or `null` for terminal/off-path states. */
export function nextStatus(status: RecordingStatus): RecordingStatus | null {
  const i = HAPPY_PATH.indexOf(status);
  if (i === -1 || i === HAPPY_PATH.length - 1) return null;
  return HAPPY_PATH[i + 1] ?? null;
}

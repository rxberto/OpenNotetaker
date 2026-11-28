/**
 * Error classification for pipeline steps (see CLAUDE.md → Errores).
 * - retryable: network, 429, 5xx → exponential backoff
 * - quota: 402 / exhausted quota → `quota_blocked`, retried when the quota resets
 * - fatal: corrupt audio, unsupported format → `failed`, no retry
 */
export const ERROR_KINDS = ["retryable", "quota", "fatal"] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

export class PipelineError extends Error {
  constructor(
    readonly kind: ErrorKind,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "PipelineError";
  }
}

/** Classify an HTTP status code returned by a provider. */
export function classifyHttpStatus(status: number): ErrorKind {
  if (status === 402) return "quota";
  if (status === 408 || status === 429 || status >= 500) return "retryable";
  return "fatal";
}

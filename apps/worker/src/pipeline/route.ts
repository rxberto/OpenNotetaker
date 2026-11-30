import { UnsupportedAudioError } from "@opennotetaker/audio";
import { PipelineError } from "@opennotetaker/core";

/**
 * Hybrid speech-to-text routing (docs/ARCHITECTURE.md → Transcripción híbrida). Pure, so every
 * rule is unit-tested without providers or a database.
 */
export type TranscriptRoute = "primary" | "long_audio" | "failover" | "quality" | "manual";

export interface RouteCandidate {
  id: string;
  /** Longest audio it takes in ONE request (undefined = no limit). */
  maxDurationS?: number;
}

export interface FirstChoice {
  which: "primary" | "secondary";
  route: TranscriptRoute;
}

const limit = (c: RouteCandidate) => c.maxDurationS ?? Number.POSITIVE_INFINITY;

/** From the third attempt of the same job, start with the other provider. */
export const SWITCH_AFTER_RETRIES = 2;

export function chooseFirst(opts: {
  mode: "single" | "hybrid";
  durationS: number;
  primary: RouteCandidate;
  secondary: RouteCandidate | null;
  retryCount: number;
}): FirstChoice {
  const { mode, durationS, primary, secondary, retryCount } = opts;
  if (mode !== "hybrid" || !secondary) return { which: "primary", route: "primary" };
  // Too long for one request with the primary: use the provider that needs fewer requests
  // (one request = no speaker drift between chunks).
  const usual: FirstChoice =
    durationS > limit(primary) && limit(secondary) > limit(primary)
      ? { which: "secondary", route: "long_audio" }
      : { which: "primary", route: "primary" };
  // Third attempt of the same job: switch to the OTHER provider than the usual first choice
  // (before, long audio "switched" to the provider that had already failed twice).
  if (retryCount >= SWITCH_AFTER_RETRIES) {
    return { which: usual.which === "primary" ? "secondary" : "primary", route: "failover" };
  }
  return usual;
}

/** Errors that the other provider can fix right away: a rejected key, no credit, a 4xx. */
export function canFailOver(err: unknown): boolean {
  if (err instanceof UnsupportedAudioError) return false; // the audio itself is the problem
  return err instanceof PipelineError && (err.kind === "fatal" || err.kind === "quota");
}

/** Both providers failed: retryable wins (try again later), then quota, then fatal. */
export function combineErrors(first: unknown, second: unknown): PipelineError {
  const kindOf = (e: unknown) => (e instanceof PipelineError ? e.kind : "retryable");
  const kinds = [kindOf(first), kindOf(second)];
  const kind = kinds.includes("retryable")
    ? "retryable"
    : kinds.includes("quota")
      ? "quota"
      : "fatal";
  const msg = (e: unknown) => (e instanceof Error ? e.message : "unknown error");
  return new PipelineError(kind, `${msg(first)} · then ${msg(second)}`, { cause: second });
}

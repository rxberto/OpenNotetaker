import {
  type Chunk,
  mergeChunkSegments,
  planChunks,
  SPEECH_DEPENDENT_DEFECTS,
  type SpeechProfile,
  type TimedSegment,
  transcriptDefects,
  UnsupportedAudioError,
  wordCount,
} from "@opennotetaker/audio";
import { PipelineError } from "@opennotetaker/core";
import { canFailOver, chooseFirst, combineErrors, type TranscriptRoute } from "./route";

/** Overlap between chunks: long enough to match speakers across the boundary. */
export const OVERLAP_S = 60;
const CHUNK_CONCURRENCY = 2;

export interface ChunkResult {
  segments: TimedSegment[];
  language: string;
  costEur: number;
}

/** A speech-to-text provider, already wired to ffmpeg (transcribes one slice of the file). */
export interface SttEngine {
  id: string;
  model: string;
  maxDurationS?: number;
  transcribeChunk(chunk: Chunk, single: boolean): Promise<ChunkResult>;
}

/** Paid chunks: saved (with their ledger row) as soon as a call succeeds; reused on retry. */
export interface ChunkStore {
  find(engine: SttEngine, chunk: Chunk): Promise<ChunkResult | null>;
  save(engine: SttEngine, chunk: Chunk, result: ChunkResult): Promise<void>;
}

/**
 * Every paid request is logged before it is sent and closed after it (stt_attempts). A request
 * that never brings back a transcript may still have been billed; those are capped per chunk.
 */
export type AttemptEnd = "ok" | "rejected" | "lost";
export interface AttemptLog {
  /** Attempts for this chunk that may have been billed without a result (lost or unfinished). */
  unconfirmed(engine: SttEngine, chunk: Chunk): Promise<number>;
  start(engine: SttEngine, chunk: Chunk): Promise<string>;
  finish(id: string, end: AttemptEnd, error?: string): Promise<void>;
}

/** Per chunk and provider: after this many possibly-billed failures, stop paying for it. */
export const MAX_UNCONFIRMED_PER_CHUNK = 2;

/** The provider refused (not billed) vs. no usable answer (maybe billed). */
export function attemptEnd(err: unknown): AttemptEnd {
  if (err instanceof UnsupportedAudioError) return "rejected"; // ffmpeg failed before sending
  if (err instanceof PipelineError && err.rejected) return "rejected";
  return "lost";
}

export interface SttOutcome {
  provider: string;
  model: string;
  route: TranscriptRoute;
  language: string;
  segments: TimedSegment[];
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await fn(items[i] as T);
      }
    }),
  );
  return results;
}

/** One provider over the whole file: chunks it if needed, reusing chunks already paid for. */
export async function runEngine(
  engine: SttEngine,
  durationS: number,
  store: ChunkStore,
  route: TranscriptRoute,
  attempts?: AttemptLog,
): Promise<SttOutcome> {
  const chunks = planChunks(durationS, engine.maxDurationS ?? Number.POSITIVE_INFINITY, OVERLAP_S);
  const single = chunks.length === 1;
  const results = await mapLimit(chunks, CHUNK_CONCURRENCY, async (chunk) => {
    const paid = await store.find(engine, chunk);
    if (paid) return paid;
    if (!attempts) {
      const result = await engine.transcribeChunk(chunk, single);
      await store.save(engine, chunk, result);
      return result;
    }
    const unconfirmed = await attempts.unconfirmed(engine, chunk);
    if (unconfirmed >= MAX_UNCONFIRMED_PER_CHUNK) {
      // Fatal on purpose: no automatic retry pays a third time (hybrid mode may still fail
      // over to the other provider, which has its own cap).
      throw new PipelineError(
        "fatal",
        `${engine.id}: ${unconfirmed} requests for this part of the audio got no transcript back (they may have been billed); stopped to avoid paying again`,
      );
    }
    const id = await attempts.start(engine, chunk);
    let result: ChunkResult;
    try {
      result = await engine.transcribeChunk(chunk, single);
    } catch (err) {
      await attempts.finish(id, attemptEnd(err), err instanceof Error ? err.message : undefined);
      throw err;
    }
    await store.save(engine, chunk, result);
    await attempts.finish(id, "ok");
    return result;
  });
  return {
    provider: engine.id,
    model: engine.model,
    route,
    language: results.find((r) => r.language !== "und")?.language ?? "und",
    segments: mergeChunkSegments(
      chunks,
      results.map((r) => r.segments),
      OVERLAP_S,
    ),
  };
}

export interface OrchestratorOptions {
  mode: "single" | "hybrid";
  durationS: number;
  primary: SttEngine;
  secondary: SttEngine | null;
  retryCount: number;
  store: ChunkStore;
  /** Called before spending on the second provider (budget check); may throw. */
  beforeSecondProvider: () => Promise<void>;
  /** A failover happened (to alert admins on a rejected key or no credit). */
  onFailover?: (err: unknown, from: SttEngine, to: SttEngine) => Promise<void>;
  /** Paid-request log (caps possibly-billed failures per chunk). */
  attempts?: AttemptLog;
  /**
   * Where people actually speak (ffmpeg silencedetect). Only measured when a transcript looks
   * truncated or sparse, so silence never pays for a second transcription.
   */
  speech?: () => Promise<SpeechProfile | null>;
  /** The first transcript had objective defects and the other provider was tried. */
  onQualityRetry?: (defects: string[], from: SttEngine, to: SttEngine) => void;
}

/**
 * Hybrid speech-to-text: route by length, fail over to the other provider on a rejected key /
 * no credit / 4xx, and redo once with the other provider when the transcript is objectively
 * broken. Single mode (or one key) is exactly the configured provider, as before.
 */
export async function transcribeRecording(o: OrchestratorOptions): Promise<SttOutcome> {
  const first = chooseFirst({
    mode: o.mode,
    durationS: o.durationS,
    primary: o.primary,
    secondary: o.secondary,
    retryCount: o.retryCount,
  });
  const a = first.which === "primary" ? o.primary : (o.secondary as SttEngine);
  const b = o.mode === "hybrid" ? (first.which === "primary" ? o.secondary : o.primary) : null;

  let outcome: SttOutcome;
  try {
    outcome = await runEngine(a, o.durationS, o.store, first.route, o.attempts);
  } catch (err) {
    if (!b || !canFailOver(err)) throw err;
    await o.onFailover?.(err, a, b);
    await o.beforeSecondProvider();
    try {
      return await runEngine(b, o.durationS, o.store, "failover", o.attempts);
    } catch (err2) {
      throw combineErrors(err, err2);
    }
  }

  let defects = transcriptDefects(outcome.segments, o.durationS);
  let profile: SpeechProfile | undefined;
  if (b && o.speech && defects.some((d) => SPEECH_DEPENDENT_DEFECTS.includes(d))) {
    profile = (await o.speech().catch(() => null)) ?? undefined;
    if (profile) defects = transcriptDefects(outcome.segments, o.durationS, profile);
  }
  if (!b || defects.length === 0) return outcome;
  o.onQualityRetry?.(defects, a, b);
  try {
    await o.beforeSecondProvider();
    const redo = await runEngine(b, o.durationS, o.store, "quality", o.attempts);
    const better =
      transcriptDefects(redo.segments, o.durationS, profile).length === 0 ||
      wordCount(redo.segments) > wordCount(outcome.segments);
    return better ? redo : outcome;
  } catch {
    // The first transcript is usable, just imperfect: never fail the recording for this.
    return outcome;
  }
}

import { openAsBlob } from "node:fs";
import { classifyHttpStatus, PipelineError } from "@opennotetaker/core";
import { z } from "zod";
import { usdToEur } from "../money";
import type { AudioInput, Segment, TranscriptionProvider, TranscriptionResult } from "../types";
import { requestNeverSent } from "./net";
import { estimateSttUsd } from "./pricing";

const ENDPOINT = "https://api.mistral.ai/v1/audio/transcriptions";

/**
 * Voxtral's limit is its context window (audio + context_bias), not a documented duration.
 * ~22 audio tokens/s → 20-minute chunks (~26K tokens) fit even the smaller 32K window.
 */
export const MISTRAL_MAX_CHUNK_S = 20 * 60;
/** Hard cap per chunk request (a hung connection becomes a retryable error, never a stuck job). */
const REQUEST_TIMEOUT_MS = 10 * 60 * 1000;

const responseSchema = z.object({
  model: z.string().optional(),
  text: z.string(),
  language: z.string().nullable().optional(),
  // Lenient on purpose: a paid transcript is kept even if the segment details change shape
  // (falls back to the plain text, see toSegments).
  segments: z
    .array(
      z.object({
        text: z.string(),
        start: z.number(),
        end: z.number(),
        speaker_id: z.union([z.string(), z.number()]).nullable().optional(),
      }),
    )
    .catch([])
    .default([]),
  usage: z
    .object({ prompt_audio_seconds: z.number().nullable().optional() })
    .partial()
    .nullable()
    .optional()
    .catch(undefined),
});

export type MistralResponse = z.infer<typeof responseSchema>;

/** Maps provider speaker ids to stable S1, S2… labels in order of first appearance. */
export function toSegments(response: MistralResponse): Segment[] {
  const labels = new Map<string, string>();
  const segments = response.segments.length
    ? response.segments
    : [{ text: response.text, start: 0, end: 0, speaker_id: null }];
  return segments
    .filter((s) => s.text.trim())
    .map((s) => {
      const key = s.speaker_id == null ? "?" : String(s.speaker_id);
      if (!labels.has(key)) labels.set(key, `S${labels.size + 1}`);
      return { start: s.start, end: s.end, speaker: labels.get(key) ?? "S1", text: s.text.trim() };
    });
}

export interface MistralOptions {
  apiKey: string;
  model: string;
  usdToEurRate: number;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class MistralTranscriptionProvider implements TranscriptionProvider {
  readonly id = "mistral";
  readonly maxDurationS = MISTRAL_MAX_CHUNK_S;

  constructor(private readonly opts: MistralOptions) {}

  get model() {
    return this.opts.model;
  }

  /** List price in EUR of transcribing `durationS` seconds (logged before each request). */
  estimateCostEur(durationS: number, opts: { glossary?: boolean } = {}): number {
    return usdToEur(
      estimateSttUsd("mistral", this.opts.model, durationS, opts),
      this.opts.usdToEurRate,
    );
  }

  async transcribe(
    input: AudioInput,
    opts: { language?: string; diarize: boolean; glossary?: string[] },
  ): Promise<TranscriptionResult> {
    const form = new FormData();
    form.append("file", await openAsBlob(input.path, { type: input.mime }), "audio");
    form.append("model", this.opts.model);
    form.append("timestamp_granularities", "segment");
    if (opts.diarize) form.append("diarize", "true");
    if (opts.language) form.append("language", opts.language);
    for (const term of (opts.glossary ?? []).slice(0, 100)) form.append("context_bias", term);

    const doFetch = this.opts.fetch ?? fetch;
    let res: Response;
    try {
      res = await doFetch(ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.opts.apiKey}` },
        body: form,
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? REQUEST_TIMEOUT_MS),
      });
    } catch (cause) {
      throw new PipelineError("retryable", "Mistral: network error", {
        cause,
        rejected: requestNeverSent(cause),
      });
    }

    if (!res.ok) {
      // Never include the response body: keep logs free of anything content-like.
      const kind =
        res.status === 401 || res.status === 403 ? "fatal" : classifyHttpStatus(res.status);
      throw new PipelineError(kind, `Mistral transcription failed with HTTP ${res.status}`, {
        rejected: true,
      });
    }

    // The provider answered 2xx, so the work is probably billed: an unreadable body is a
    // non-retryable error (a retry would pay again) and the attempt is recorded as "lost".
    const body: unknown = await res.json().catch(() => null);
    const parsed = responseSchema.safeParse(body);
    if (!parsed.success) {
      throw new PipelineError("fatal", "Mistral: unexpected response shape");
    }
    const segments = toSegments(parsed.data);
    const durationS =
      parsed.data.usage?.prompt_audio_seconds ??
      Math.max(input.durationS, segments.at(-1)?.end ?? 0);
    return {
      segments,
      language: parsed.data.language ?? opts.language ?? "und",
      durationS,
      usage: {
        units: durationS,
        unit: "seconds",
        costEur: usdToEur(
          estimateSttUsd("mistral", this.opts.model, durationS),
          this.opts.usdToEurRate,
        ),
      },
    };
  }
}

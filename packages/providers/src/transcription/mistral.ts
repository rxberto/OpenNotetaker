import { openAsBlob } from "node:fs";
import { classifyHttpStatus, PipelineError } from "@opennotetaker/core";
import { z } from "zod";
import { usdToEur } from "../money";
import type { AudioInput, Segment, TranscriptionProvider, TranscriptionResult } from "../types";

const ENDPOINT = "https://api.mistral.ai/v1/audio/transcriptions";

/**
 * USD per minute of audio (docs.mistral.ai/inference/pricing, checked 2026-11-28).
 * Unknown models fall back to the Small price so costs are never under-reported.
 */
const USD_PER_MINUTE: Record<string, number> = {
  "voxtral-mini-transcribe": 0.0035,
  "voxtral-small-transcribe": 0.004,
};
const priceFor = (model: string) =>
  Object.entries(USD_PER_MINUTE).find(([prefix]) => model.startsWith(prefix))?.[1] ?? 0.004;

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
  segments: z
    .array(
      z.object({
        text: z.string(),
        start: z.number(),
        end: z.number(),
        speaker_id: z.union([z.string(), z.number()]).nullable().optional(),
      }),
    )
    .default([]),
  usage: z.object({ prompt_audio_seconds: z.number().optional() }).partial().optional(),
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
      throw new PipelineError("retryable", "Mistral: network error", { cause });
    }

    if (!res.ok) {
      // Never include the response body: keep logs free of anything content-like.
      const kind =
        res.status === 401 || res.status === 403 ? "fatal" : classifyHttpStatus(res.status);
      throw new PipelineError(kind, `Mistral transcription failed with HTTP ${res.status}`);
    }

    const parsed = responseSchema.safeParse(await res.json());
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
        costEur: usdToEur((durationS / 60) * priceFor(this.opts.model), this.opts.usdToEurRate),
      },
    };
  }
}

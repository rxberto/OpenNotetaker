import { openAsBlob } from "node:fs";
import { classifyHttpStatus, PipelineError } from "@opennotetaker/core";
import { z } from "zod";
import { usdToEur } from "../money";
import type { AudioInput, Segment, TranscriptionProvider, TranscriptionResult } from "../types";

const ENDPOINT = "https://api.elevenlabs.io/v1/speech-to-text";

/** USD per hour (elevenlabs.io/pricing/api, checked 2026-11-28): Scribe batch + keyterms. */
const USD_PER_HOUR = 0.2;
const KEYTERMS_USD_PER_HOUR = 0.05;

/**
 * Scribe accepts very long files in one request (no cross-chunk speaker drift), but the call is
 * synchronous and Node's fetch stops waiting for response headers after 5 min. Until Scribe's
 * latency on long files is measured, one request carries at most 2 h; longer audio is chunked.
 */
export const ELEVENLABS_MAX_DURATION_S = 2 * 60 * 60;
/** Hard cap per request (a hung connection becomes a retryable error, never a stuck job). */
const REQUEST_TIMEOUT_MS = 15 * 60 * 1000;

const wordSchema = z.object({
  text: z.string(),
  type: z.enum(["word", "spacing", "audio_event"]),
  start: z.number().nullable().optional(),
  end: z.number().nullable().optional(),
  speaker_id: z.string().nullable().optional(),
});

const responseSchema = z.object({
  language_code: z.string().nullable().optional(),
  text: z.string(),
  words: z.array(wordSchema).default([]),
  audio_duration_secs: z.number().nullable().optional(),
});

export type ElevenLabsResponse = z.infer<typeof responseSchema>;

const PAUSE_SPLIT_S = 1.5;
const MAX_SEGMENT_S = 30;

/**
 * Scribe returns words with their own timestamps and speaker. We group them into segments:
 * a new segment starts when the speaker changes, after a pause, at the end of a long
 * sentence, or every ~30 s. Speakers become S1, S2… in order of appearance.
 */
export function wordsToSegments(response: ElevenLabsResponse): Segment[] {
  const labels = new Map<string, string>();
  const label = (id: string | null | undefined) => {
    const key = id ?? "?";
    if (!labels.has(key)) labels.set(key, `S${labels.size + 1}`);
    return labels.get(key) ?? "S1";
  };

  const segments: Segment[] = [];
  let current: Segment | null = null;
  for (const w of response.words) {
    if (w.type === "audio_event") continue;
    if (w.type === "spacing") {
      if (current) current.text += w.text;
      continue;
    }
    const prevEnd: number = current ? current.end : 0;
    const start: number = w.start ?? prevEnd;
    const end: number = w.end ?? start;
    const speaker = label(w.speaker_id);
    const split: boolean =
      !current ||
      current.speaker !== speaker ||
      start - current.end > PAUSE_SPLIT_S ||
      (end - current.start > MAX_SEGMENT_S && /[.!?…]\s*$/.test(current.text));
    if (split) {
      if (current) segments.push(current);
      current = { start, end, speaker, text: w.text };
    } else if (current) {
      current.text += w.text;
      current.end = end;
    }
  }
  if (current) segments.push(current);
  return segments
    .map((s) => ({ ...s, text: s.text.replace(/\s+/g, " ").trim() }))
    .filter((s) => s.text);
}

export interface ElevenLabsOptions {
  apiKey: string;
  model: string;
  usdToEurRate: number;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class ElevenLabsTranscriptionProvider implements TranscriptionProvider {
  readonly id = "elevenlabs";
  readonly maxDurationS = ELEVENLABS_MAX_DURATION_S;

  constructor(private readonly opts: ElevenLabsOptions) {}

  get model() {
    return this.opts.model;
  }

  async transcribe(
    input: AudioInput,
    opts: { language?: string; diarize: boolean; glossary?: string[] },
  ): Promise<TranscriptionResult> {
    const form = new FormData();
    form.append("file", await openAsBlob(input.path, { type: input.mime }), "audio");
    form.append("model_id", this.opts.model);
    form.append("diarize", String(opts.diarize));
    form.append("timestamps_granularity", "word");
    form.append("tag_audio_events", "false");
    if (opts.language) form.append("language_code", opts.language);
    // Keyterms: ≤ 50 chars and ≤ 5 words each, no < > { } [ ] \ (documented limits).
    const keyterms = (opts.glossary ?? [])
      .map((k) => k.replace(/[<>{}[\]\\]/g, "").trim())
      .filter((k) => k && k.length <= 50 && k.split(/\s+/).length <= 5)
      .slice(0, 100);
    for (const k of keyterms) form.append("keyterms", k);

    const doFetch = this.opts.fetch ?? fetch;
    let res: Response;
    try {
      res = await doFetch(ENDPOINT, {
        method: "POST",
        headers: { "xi-api-key": this.opts.apiKey },
        body: form,
        signal: AbortSignal.timeout(this.opts.timeoutMs ?? REQUEST_TIMEOUT_MS),
      });
    } catch (cause) {
      throw new PipelineError("retryable", "ElevenLabs: network error", { cause });
    }
    if (!res.ok) {
      const kind =
        res.status === 401 || res.status === 403 ? "fatal" : classifyHttpStatus(res.status);
      throw new PipelineError(kind, `ElevenLabs transcription failed with HTTP ${res.status}`);
    }

    const parsed = responseSchema.safeParse(await res.json());
    if (!parsed.success) throw new PipelineError("fatal", "ElevenLabs: unexpected response shape");
    const segments = wordsToSegments(parsed.data);
    const durationS =
      parsed.data.audio_duration_secs ?? Math.max(input.durationS, segments.at(-1)?.end ?? 0);
    const usdPerHour = USD_PER_HOUR + (keyterms.length > 0 ? KEYTERMS_USD_PER_HOUR : 0);
    return {
      segments,
      language: parsed.data.language_code?.slice(0, 2) ?? opts.language ?? "und",
      durationS,
      usage: {
        units: durationS,
        unit: "seconds",
        costEur: usdToEur((durationS / 3600) * usdPerHour, this.opts.usdToEurRate),
      },
    };
  }
}

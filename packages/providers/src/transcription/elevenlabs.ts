import { openAsBlob } from "node:fs";
import { classifyHttpStatus, PipelineError } from "@opennotetaker/core";
import { z } from "zod";
import { usdToEur } from "../money";
import type { AudioInput, Segment, TranscriptionProvider, TranscriptionResult } from "../types";
import { requestNeverSent } from "./net";
import { estimateSttUsd } from "./pricing";

const ENDPOINT = "https://api.elevenlabs.io/v1/speech-to-text";

/**
 * Scribe accepts very long files in one request, but the call is synchronous and Node's fetch
 * stops waiting for response headers after 300 s (its built-in headersTimeout), whatever our
 * own timeout says. Measured in production: 38 min of audio took ~120 s. One request therefore
 * carries at most 45 min (~140 s, half the limit); longer audio is chunked. Before this cap,
 * a 2 h file timed out client-side after the provider had already started (and billed) the work,
 * and every retry paid again.
 */
export const ELEVENLABS_MAX_DURATION_S = 45 * 60;
/** Hard cap per request (a hung connection becomes a retryable error, never a stuck job). */
const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;

const wordSchema = z.object({
  text: z.string(),
  // Lenient on purpose: an unknown new word type must not throw away a paid transcript.
  type: z.string().catch("word"),
  start: z.number().nullable().optional(),
  end: z.number().nullable().optional(),
  speaker_id: z.string().nullable().optional(),
});

const responseSchema = z.object({
  language_code: z.string().nullable().optional(),
  text: z.string(),
  words: z.array(wordSchema).catch([]).default([]),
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
    if (w.type !== "word" && w.type !== "spacing") continue; // audio_event and unknown types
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
  if (segments.length === 0 && response.text.trim()) {
    // No usable word timings: keep the paid text as one segment rather than nothing.
    segments.push({ start: 0, end: 0, speaker: "S1", text: response.text });
  }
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

  /** List price in EUR of transcribing `durationS` seconds (logged before each request). */
  estimateCostEur(durationS: number, opts: { glossary?: boolean } = {}): number {
    return usdToEur(
      estimateSttUsd("elevenlabs", this.opts.model, durationS, opts),
      this.opts.usdToEurRate,
    );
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
      throw new PipelineError("retryable", "ElevenLabs: network error", {
        cause,
        rejected: requestNeverSent(cause),
      });
    }
    if (!res.ok) {
      const kind =
        res.status === 401 || res.status === 403 ? "fatal" : classifyHttpStatus(res.status);
      throw new PipelineError(kind, `ElevenLabs transcription failed with HTTP ${res.status}`, {
        rejected: true,
      });
    }

    // The provider answered 2xx, so the work is probably billed: an unreadable body is a
    // non-retryable error (a retry would pay again) and the attempt is recorded as "lost".
    const body: unknown = await res.json().catch(() => null);
    const parsed = responseSchema.safeParse(body);
    if (!parsed.success) throw new PipelineError("fatal", "ElevenLabs: unexpected response shape");
    const segments = wordsToSegments(parsed.data);
    const durationS =
      parsed.data.audio_duration_secs ?? Math.max(input.durationS, segments.at(-1)?.end ?? 0);
    return {
      segments,
      language: parsed.data.language_code?.slice(0, 2) ?? opts.language ?? "und",
      durationS,
      usage: {
        units: durationS,
        unit: "seconds",
        costEur: usdToEur(
          estimateSttUsd("elevenlabs", this.opts.model, durationS, {
            glossary: keyterms.length > 0,
          }),
          this.opts.usdToEurRate,
        ),
      },
    };
  }
}

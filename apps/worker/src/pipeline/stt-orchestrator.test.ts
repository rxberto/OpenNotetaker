import type { Chunk } from "@opennotetaker/audio";
import { PipelineError } from "@opennotetaker/core";
import { describe, expect, it, vi } from "vitest";
import {
  type ChunkResult,
  type ChunkStore,
  type SttEngine,
  transcribeRecording,
} from "./stt-orchestrator";

/** Plausible speech: one 9 s segment every 10 s across the chunk. */
const speech = (
  chunk: Chunk,
  text = "una frase normal con varias palabras para contar",
): ChunkResult => ({
  language: "es",
  costEur: chunk.duration / 3600,
  segments: Array.from({ length: Math.floor(chunk.duration / 10) }, (_, i) => ({
    start: i * 10,
    end: i * 10 + 9,
    speaker: "S1",
    text: `${text} ${i}`,
  })),
});

function engine(
  id: string,
  maxDurationS?: number,
  behave?: (chunk: Chunk, call: number) => ChunkResult,
) {
  let call = 0;
  const e: SttEngine & { calls: Chunk[] } = {
    id,
    model: `${id}-model`,
    ...(maxDurationS ? { maxDurationS } : {}),
    calls: [],
    async transcribeChunk(chunk) {
      e.calls.push(chunk);
      const n = call++;
      return behave ? behave(chunk, n) : speech(chunk);
    },
  };
  return e;
}

function memoryStore(): ChunkStore & { saved: number } {
  const paid = new Map<string, ChunkResult>();
  const key = (e: SttEngine, c: Chunk) => `${e.id}/${e.model}/${c.start}/${c.duration}`;
  const store = {
    saved: 0,
    find: async (e: SttEngine, c: Chunk) => paid.get(key(e, c)) ?? null,
    save: async (e: SttEngine, c: Chunk, r: ChunkResult) => {
      paid.set(key(e, c), r);
      store.saved++;
    },
  };
  return store;
}

const base = () => ({
  mode: "hybrid" as const,
  retryCount: 0,
  store: memoryStore(),
  beforeSecondProvider: vi.fn(async () => {}),
});

describe("transcribeRecording", () => {
  it("single mode: only the configured provider, chunked with a 60 s overlap", async () => {
    const mistral = engine("mistral", 1200);
    const eleven = engine("elevenlabs", 7200);
    const out = await transcribeRecording({
      ...base(),
      mode: "single",
      durationS: 3600,
      primary: mistral,
      secondary: eleven,
    });
    expect(out).toMatchObject({ provider: "mistral", route: "primary" });
    expect(mistral.calls.map((c) => c.start)).toEqual([0, 1140, 2280, 3420]);
    expect(eleven.calls).toHaveLength(0);
  });

  it("hybrid: a 1 h meeting goes to ElevenLabs in ONE request", async () => {
    const mistral = engine("mistral", 1200);
    const eleven = engine("elevenlabs", 7200);
    const out = await transcribeRecording({
      ...base(),
      durationS: 3600,
      primary: mistral,
      secondary: eleven,
    });
    expect(out).toMatchObject({ provider: "elevenlabs", route: "long_audio" });
    expect(eleven.calls).toEqual([{ index: 0, start: 0, duration: 3600 }]);
    expect(mistral.calls).toHaveLength(0);
  });

  it("hybrid: a rejected key fails over to the other provider in the same job", async () => {
    const mistral = engine("mistral", 1200, () => {
      throw new PipelineError("fatal", "Mistral transcription failed with HTTP 401");
    });
    const eleven = engine("elevenlabs", 7200);
    const o = base();
    const onFailover = vi.fn(async () => {});
    const out = await transcribeRecording({
      ...o,
      durationS: 300,
      primary: mistral,
      secondary: eleven,
      onFailover,
    });
    expect(out).toMatchObject({ provider: "elevenlabs", route: "failover" });
    expect(onFailover).toHaveBeenCalledOnce();
    expect(o.beforeSecondProvider).toHaveBeenCalledOnce(); // budget re-checked before paying again
  });

  it("transient errors are NOT failed over (pg-boss retries with backoff)", async () => {
    const mistral = engine("mistral", 1200, () => {
      throw new PipelineError("retryable", "HTTP 503");
    });
    const eleven = engine("elevenlabs", 7200);
    await expect(
      transcribeRecording({ ...base(), durationS: 300, primary: mistral, secondary: eleven }),
    ).rejects.toMatchObject({ kind: "retryable" });
    expect(eleven.calls).toHaveLength(0);
  });

  it("from the third attempt it starts with the other provider", async () => {
    const mistral = engine("mistral", 1200);
    const eleven = engine("elevenlabs", 7200);
    const out = await transcribeRecording({
      ...base(),
      retryCount: 2,
      durationS: 300,
      primary: mistral,
      secondary: eleven,
    });
    expect(out).toMatchObject({ provider: "elevenlabs", route: "failover" });
  });

  it("both fail: the combined error keeps the most hopeful kind", async () => {
    const fail = (kind: "fatal" | "quota") => () => {
      throw new PipelineError(kind, `${kind} error`);
    };
    const err = await transcribeRecording({
      ...base(),
      durationS: 300,
      primary: engine("mistral", 1200, fail("fatal")),
      secondary: engine("elevenlabs", 7200, fail("quota")),
    }).catch((e) => e);
    expect(err).toMatchObject({ kind: "quota", message: "fatal error · then quota error" });
  });

  it("a retry never pays twice for chunks already transcribed", async () => {
    const store = memoryStore();
    let failChunk3 = true;
    const mistral = engine("mistral", 1200, (chunk) => {
      if (chunk.index === 2 && failChunk3) throw new PipelineError("retryable", "HTTP 503");
      return speech(chunk);
    });
    const run = () =>
      transcribeRecording({
        ...base(),
        mode: "single",
        store,
        durationS: 3600,
        primary: mistral,
        secondary: null,
      });
    await expect(run()).rejects.toMatchObject({ kind: "retryable" });
    const firstCalls = mistral.calls.length;
    failChunk3 = false;
    await run();
    const retried = mistral.calls.slice(firstCalls).map((c) => c.index);
    expect(retried).toEqual([2]); // only the chunk that failed (3 is reused too if it was paid)
    expect(store.saved).toBe(4); // each chunk paid exactly once
  });

  it("an objectively broken transcript is redone once with the other provider", async () => {
    const looping = engine("mistral", 1200, () => ({
      language: "es",
      costEur: 0,
      segments: Array.from({ length: 6 }, (_, i) => ({
        start: i,
        end: i + 1,
        speaker: "S1",
        text: "Gracias.",
      })),
    }));
    const eleven = engine("elevenlabs", 7200);
    const onQualityRetry = vi.fn();
    const out = await transcribeRecording({
      ...base(),
      durationS: 600,
      primary: looping,
      secondary: eleven,
      onQualityRetry,
    });
    expect(onQualityRetry).toHaveBeenCalledWith(
      ["truncated", "looping", "sparse"],
      looping,
      eleven,
    );
    expect(out).toMatchObject({ provider: "elevenlabs", route: "quality" });
  });

  it("single mode never redoes a transcript (no surprise cost)", async () => {
    const empty = engine("mistral", 1200, () => ({ language: "es", costEur: 0, segments: [] }));
    const eleven = engine("elevenlabs", 7200);
    const out = await transcribeRecording({
      ...base(),
      mode: "single",
      durationS: 600,
      primary: empty,
      secondary: eleven,
    });
    expect(out.provider).toBe("mistral");
    expect(eleven.calls).toHaveLength(0);
  });
});

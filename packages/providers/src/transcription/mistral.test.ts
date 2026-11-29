import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PipelineError } from "@opennotetaker/core";
import { describe, expect, it, vi } from "vitest";
import fixture from "../__fixtures__/mistral-transcription.json";
import { MistralTranscriptionProvider } from "./mistral";

// Response shape as documented on docs.mistral.ai (file transcription, 2026-11-28).
// TODO(phase 1 close): replace with a recorded real response once an API key is available.

const audio = path.join(tmpdir(), "ont-test-audio.mp3");
writeFileSync(audio, Buffer.from("fake audio"));
const input = { path: audio, mime: "audio/mpeg", durationS: 8 };

function provider(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  return {
    fetchMock,
    p: new MistralTranscriptionProvider({
      apiKey: "test-key",
      model: "voxtral-small-transcribe-3",
      usdToEurRate: 0.9,
      fetch: fetchMock as unknown as typeof fetch,
    }),
  };
}

describe("MistralTranscriptionProvider", () => {
  it("sends diarization, segment timestamps, language and glossary", async () => {
    const { p, fetchMock } = provider(Response.json(fixture));
    await p.transcribe(input, { diarize: true, language: "es", glossary: ["Acme", "ERP"] });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.mistral.ai/v1/audio/transcriptions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("voxtral-small-transcribe-3");
    expect(form.get("diarize")).toBe("true");
    expect(form.get("timestamp_granularities")).toBe("segment");
    expect(form.get("language")).toBe("es");
    expect(form.getAll("context_bias")).toEqual(["Acme", "ERP"]);
  });

  it("maps speakers to S1/S2 labels, trims text and computes cost", async () => {
    const { p } = provider(Response.json(fixture));
    const result = await p.transcribe(input, { diarize: true, language: "es" });
    expect(result.segments.map((s) => s.speaker)).toEqual(["S1", "S2", "S1"]);
    expect(result.segments[0]?.text).toBe("Buenos días, Laura.");
    expect(result.language).toBe("es");
    expect(result.durationS).toBe(8);
    // 8 s = 0.1333 min × $0.004 × 0.9
    expect(result.usage.costEur).toBeCloseTo(0.00048, 6);
  });

  it.each([
    [402, "quota"],
    [429, "retryable"],
    [503, "retryable"],
    [401, "fatal"],
    [400, "fatal"],
  ] as const)("classifies HTTP %i as %s", async (status, kind) => {
    const { p } = provider(new Response("{}", { status }));
    const err = await p.transcribe(input, { diarize: true }).catch((e) => e);
    expect(err).toBeInstanceOf(PipelineError);
    expect(err.kind).toBe(kind);
  });

  it("treats network failures as retryable", async () => {
    const { p } = provider(new TypeError("fetch failed"));
    const err = await p.transcribe(input, { diarize: true }).catch((e) => e);
    expect(err.kind).toBe("retryable");
  });
});

describe("MistralTranscriptionProvider timeout", () => {
  it("aborts a request that hangs and reports it as retryable", async () => {
    const hang = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as typeof fetch;
    const p = new MistralTranscriptionProvider({
      apiKey: "k",
      model: "m",
      usdToEurRate: 1,
      fetch: hang,
      timeoutMs: 30,
    });
    const err = await p.transcribe(input, { diarize: true }).catch((e) => e);
    expect(err).toBeInstanceOf(PipelineError);
    expect(err.kind).toBe("retryable");
  });
});

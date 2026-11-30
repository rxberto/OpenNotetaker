import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PipelineError } from "@opennotetaker/core";
import { describe, expect, it, vi } from "vitest";
import fixture from "../__fixtures__/elevenlabs-transcription.json";
import { ElevenLabsTranscriptionProvider, wordsToSegments } from "./elevenlabs";

// Response shape as documented on elevenlabs.io/docs (speech-to-text convert, 2026-11-28).
// TODO(final real-key pass): replace with a recorded real response.

const audio = path.join(tmpdir(), "ont-test-audio-11.mp3");
writeFileSync(audio, Buffer.from("fake audio"));
const input = { path: audio, mime: "audio/mpeg", durationS: 9 };

function provider(response: Response | Error) {
  const fetchMock = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  return {
    fetchMock,
    p: new ElevenLabsTranscriptionProvider({
      apiKey: "xi-test",
      model: "scribe_v3",
      usdToEurRate: 1,
      fetch: fetchMock as unknown as typeof fetch,
    }),
  };
}

describe("wordsToSegments", () => {
  it("groups words by speaker and pauses, skipping audio events", () => {
    const segs = wordsToSegments(fixture as never);
    expect(segs).toEqual([
      { start: 0.12, end: 1.1, speaker: "S1", text: "Buenos días, Laura." },
      { start: 1.7, end: 2.6, speaker: "S2", text: "Nada, encantada." },
      { start: 5.0, end: 6.6, speaker: "S1", text: "Te mando la propuesta el viernes." },
    ]);
  });
});

describe("ElevenLabsTranscriptionProvider", () => {
  it("sends Scribe with diarization, word timestamps and keyterms", async () => {
    const { p, fetchMock } = provider(Response.json(fixture));
    const result = await p.transcribe(input, {
      diarize: true,
      language: "es",
      glossary: ["Acme", "a<b>", "x".repeat(60)],
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("xi-test");
    const form = init.body as FormData;
    expect(form.get("model_id")).toBe("scribe_v3");
    expect(form.get("diarize")).toBe("true");
    expect(form.get("timestamps_granularity")).toBe("word");
    expect(form.get("language_code")).toBe("es");
    expect(form.getAll("keyterms")).toEqual(["Acme", "ab"]);
    expect(result.durationS).toBe(9.2);
    expect(result.language).toBe("es");
    // 9.2 s × ($0.20 + $0.05 keyterms) / 3600
    expect(result.usage.costEur).toBeCloseTo((9.2 * 0.25) / 3600, 6);
  });

  it.each([
    [401, "fatal"],
    [402, "quota"],
    [429, "retryable"],
    [500, "retryable"],
    [422, "fatal"],
  ] as const)("classifies HTTP %i as %s", async (status, kind) => {
    const { p } = provider(new Response("{}", { status }));
    const err = await p.transcribe(input, { diarize: true }).catch((e) => e);
    expect(err).toBeInstanceOf(PipelineError);
    expect(err.kind).toBe(kind);
  });
});

describe("ElevenLabsTranscriptionProvider timeout", () => {
  it("aborts a request that hangs and reports it as retryable", async () => {
    const hang = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as typeof fetch;
    const p = new ElevenLabsTranscriptionProvider({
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

describe("spend safety", () => {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  it("keeps a paid transcript when the word list changes shape", async () => {
    const { p } = provider(
      json({
        text: "Hola a todos.",
        language_code: "spa",
        words: [{ text: "Hola", type: "new_kind" }],
      }),
    );
    const r = await p.transcribe(input, { diarize: true });
    expect(r.segments.map((s) => s.text).join(" ")).toContain("Hola");
  });

  it("an unreadable 200 is fatal (a retry would pay again) and may have been billed", async () => {
    const { p } = provider(new Response("<html>oops</html>", { status: 200 }));
    const err = await p.transcribe(input, { diarize: true }).catch((e) => e);
    expect(err).toMatchObject({ kind: "fatal", rejected: false });
  });

  it("an HTTP error is a refusal (not billed)", async () => {
    const { p } = provider(new Response("{}", { status: 503 }));
    const err = await p.transcribe(input, { diarize: true }).catch((e) => e);
    expect(err).toMatchObject({ kind: "retryable", rejected: true });
  });

  it("a connection that never opened is not billed; a timeout may be", async () => {
    const refused = Object.assign(new TypeError("fetch failed"), {
      cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }),
    });
    const a = await provider(refused)
      .p.transcribe(input, { diarize: true })
      .catch((e) => e);
    expect(a).toMatchObject({ kind: "retryable", rejected: true });
    const timeout = Object.assign(new TypeError("fetch failed"), {
      cause: Object.assign(new Error("headers"), { code: "UND_ERR_HEADERS_TIMEOUT" }),
    });
    const b = await provider(timeout)
      .p.transcribe(input, { diarize: true })
      .catch((e) => e);
    expect(b).toMatchObject({ kind: "retryable", rejected: false });
  });

  it("estimates exactly what it bills, with the glossary surcharge", () => {
    const { p } = provider(new Error("unused"));
    expect(p.estimateCostEur(3600)).toBeCloseTo(0.2, 6);
    expect(p.estimateCostEur(3600, { glossary: true })).toBeCloseTo(0.25, 6);
  });
});

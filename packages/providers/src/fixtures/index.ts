import { SAMPLE_DURATION_S, sampleAnalysis, sampleSegments } from "@opennotetaker/prompts/fixtures";
import type { ZodType } from "zod";
import type { AudioInput, ChatChunk, LlmProvider, Msg, TranscriptionProvider } from "../types";

/**
 * Offline providers that return the bundled sample meeting. For development, e2e tests and
 * screenshots: no network, no cost. Enabled with AI_PROVIDERS=fixtures.
 */
export class FixtureTranscriptionProvider implements TranscriptionProvider {
  readonly id = "fixtures";
  readonly model = "sample-meeting";

  async transcribe(input: AudioInput) {
    // Stretch the sample timeline over the real audio so the player and stats line up.
    const scale = input.durationS > 0 ? input.durationS / SAMPLE_DURATION_S : 1;
    return {
      segments: sampleSegments.map((s) => ({ ...s, start: s.start * scale, end: s.end * scale })),
      language: "es",
      durationS: input.durationS,
      usage: { units: input.durationS, unit: "seconds" as const, costEur: 0 },
    };
  }
}

export class FixtureLlmProvider implements LlmProvider {
  readonly id = "fixtures";
  readonly model = "sample-analysis";

  async generateStructured<T>(schema: ZodType<T>, _messages: Msg[]) {
    return {
      data: schema.parse(sampleAnalysis),
      usage: { units: 0, unit: "tokens" as const, costEur: 0 },
    };
  }

  async *chat(): AsyncIterable<ChatChunk> {
    yield { type: "text", text: "Respuesta de ejemplo (modo fixtures)." };
    yield { type: "done", usage: { units: 0, unit: "tokens", costEur: 0 } };
  }
}

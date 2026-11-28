import type { WorkerEnv } from "@opennotetaker/config";
import { PipelineError } from "@opennotetaker/core";
import {
  AnthropicLlmProvider,
  ElevenLabsTranscriptionProvider,
  FixtureLlmProvider,
  FixtureTranscriptionProvider,
  type LlmProvider,
  LocalStorageProvider,
  MistralTranscriptionProvider,
  type TranscriptionProvider,
} from "@opennotetaker/providers";

export interface Providers {
  transcription: () => TranscriptionProvider;
  llm: () => LlmProvider;
  storage: LocalStorageProvider;
}

const notConfigured = (name: string): never => {
  throw new PipelineError(
    "fatal",
    `${name} is not configured: set it in .env and restart the worker`,
  );
};

/** Builds providers lazily so a missing key fails the recording, not the worker boot. */
export function createProviders(env: WorkerEnv): Providers {
  const storage = new LocalStorageProvider(env.STORAGE_DIR);
  if (env.AI_PROVIDERS === "fixtures") {
    const t = new FixtureTranscriptionProvider();
    const l = new FixtureLlmProvider();
    return { storage, transcription: () => t, llm: () => l };
  }
  let transcription: TranscriptionProvider | undefined;
  let llm: LlmProvider | undefined;
  return {
    storage,
    transcription: () =>
      (transcription ??=
        env.TRANSCRIPTION_PROVIDER === "elevenlabs"
          ? new ElevenLabsTranscriptionProvider({
              apiKey: env.ELEVENLABS_API_KEY ?? notConfigured("ELEVENLABS_API_KEY"),
              model: env.ELEVENLABS_STT_MODEL,
              usdToEurRate: env.USD_TO_EUR,
            })
          : new MistralTranscriptionProvider({
              apiKey: env.MISTRAL_API_KEY ?? notConfigured("MISTRAL_API_KEY"),
              model: env.MISTRAL_TRANSCRIBE_MODEL,
              usdToEurRate: env.USD_TO_EUR,
            })),
    llm: () =>
      (llm ??= new AnthropicLlmProvider({
        apiKey: env.ANTHROPIC_API_KEY ?? notConfigured("ANTHROPIC_API_KEY"),
        model: env.ANTHROPIC_ANALYSIS_MODEL,
        usdToEurRate: env.USD_TO_EUR,
      })),
  };
}

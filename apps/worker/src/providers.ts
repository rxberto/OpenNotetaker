import type { WorkerEnv } from "@opennotetaker/config";
import { PipelineError } from "@opennotetaker/core";
import {
  type AiConfig,
  type Db,
  latestUsdToEur,
  type ResolvedProvider,
  resolveAiConfig,
  type TranscriptionMode,
} from "@opennotetaker/db";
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

export interface TranscriptionPlan {
  mode: TranscriptionMode;
  primary: TranscriptionProvider;
  /** The other provider (only with its key); hybrid mode routes long audio and fails over to it. */
  secondary: TranscriptionProvider | null;
}

export interface Providers {
  transcription: () => Promise<TranscriptionProvider>;
  transcriptionPlan: () => Promise<TranscriptionPlan>;
  llm: () => Promise<LlmProvider>;
  config: () => Promise<AiConfig | null>;
  storage: LocalStorageProvider;
}

const notConfigured = (what: string): never => {
  throw new PipelineError(
    "fatal",
    `${what} is not configured: add the API key in Settings → AI providers`,
  );
};

const CACHE_MS = 30_000;

/**
 * Providers are resolved per job from Settings (admin-managed, encrypted keys) with env
 * vars taking precedence. Cached for 30 s so a key change applies almost immediately.
 */
export function createProviders(env: WorkerEnv, db: Db): Providers {
  const storage = new LocalStorageProvider(env.STORAGE_DIR);
  if (env.AI_PROVIDERS === "fixtures") {
    const t = new FixtureTranscriptionProvider();
    const l = new FixtureLlmProvider();
    return {
      storage,
      transcription: async () => t,
      transcriptionPlan: async () => ({ mode: "single", primary: t, secondary: null }),
      llm: async () => l,
      config: async () => null,
    };
  }

  let cached: { at: number; config: AiConfig } | undefined;
  const config = async () => {
    if (!cached || Date.now() - cached.at > CACHE_MS) {
      cached = {
        at: Date.now(),
        config: await resolveAiConfig(db, process.env, env.APP_ENCRYPTION_KEY, {
          llmProvider: "anthropic",
          llmModel: env.ANTHROPIC_ANALYSIS_MODEL,
          transcriptionProvider: env.TRANSCRIPTION_PROVIDER,
          transcriptionModel:
            env.TRANSCRIPTION_PROVIDER === "elevenlabs"
              ? env.ELEVENLABS_STT_MODEL
              : env.MISTRAL_TRANSCRIBE_MODEL,
          transcriptionModels: {
            mistral: env.MISTRAL_TRANSCRIBE_MODEL,
            elevenlabs: env.ELEVENLABS_STT_MODEL,
          },
        }),
      };
    }
    return cached.config;
  };

  // USD→EUR: the latest ECB daily rate (synced by the billing job), cached like the config.
  let fx: { at: number; rate: number } | undefined;
  const usdToEur = async () => {
    if (!fx || Date.now() - fx.at > CACHE_MS) {
      fx = { at: Date.now(), rate: await latestUsdToEur(db, env.USD_TO_EUR) };
    }
    return fx.rate;
  };

  const sttFor = async (t: ResolvedProvider): Promise<TranscriptionProvider> => {
    const apiKey = t.apiKey ?? notConfigured(`${t.provider} transcription`);
    if (t.provider === "elevenlabs") {
      return new ElevenLabsTranscriptionProvider({
        apiKey,
        model: t.model,
        usdToEurRate: await usdToEur(),
      });
    }
    if (t.provider === "mistral") {
      return new MistralTranscriptionProvider({
        apiKey,
        model: t.model,
        usdToEurRate: await usdToEur(),
      });
    }
    throw new PipelineError("fatal", `Transcription provider ${t.provider} is not supported yet`);
  };

  return {
    storage,
    config,
    transcription: async () => sttFor((await config()).transcription),
    transcriptionPlan: async () => {
      const c = await config();
      return {
        mode: c.transcriptionMode,
        primary: await sttFor(c.transcription),
        secondary: c.transcriptionSecondary ? await sttFor(c.transcriptionSecondary) : null,
      };
    },
    llm: async () => {
      const { llm } = await config();
      const apiKey = llm.apiKey ?? notConfigured(`${llm.provider} analysis`);
      if (llm.provider === "anthropic") {
        return new AnthropicLlmProvider({
          apiKey,
          model: llm.model,
          usdToEurRate: await usdToEur(),
        });
      }
      throw new PipelineError("fatal", `Analysis provider ${llm.provider} is not supported yet`);
    },
  };
}

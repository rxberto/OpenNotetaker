import "server-only";
import { loadBaseEnv } from "@opennotetaker/config";
import { resolveAiConfig } from "@opennotetaker/db";
import {
  AnthropicLlmProvider,
  FixtureLlmProvider,
  type LlmProvider,
} from "@opennotetaker/providers";
import { getDb } from "@/lib/db";

export class LlmNotConfiguredError extends Error {}

/**
 * LLM for interactive chat. Same resolution as the worker (Settings + env precedence). The key
 * is decrypted only for the duration of the request and never leaves the server.
 */
export async function getChatLlm(): Promise<LlmProvider> {
  if (process.env.AI_PROVIDERS === "fixtures") return new FixtureLlmProvider();
  const config = await resolveAiConfig(getDb(), process.env, loadBaseEnv().APP_ENCRYPTION_KEY, {
    llmProvider: "anthropic",
    llmModel: process.env.ANTHROPIC_ANALYSIS_MODEL ?? "claude-sonnet-5-5",
    transcriptionProvider: "mistral",
    transcriptionModel: "",
  });
  if (config.llm.provider !== "anthropic" || !config.llm.apiKey) throw new LlmNotConfiguredError();
  return new AnthropicLlmProvider({
    apiKey: config.llm.apiKey,
    model: config.llm.model,
    usdToEurRate: Number(process.env.USD_TO_EUR ?? 0.9) || 0.9,
  });
}

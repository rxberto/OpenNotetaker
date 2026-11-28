import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { classifyHttpStatus, PipelineError } from "@opennotetaker/core";
import type { ZodType } from "zod";
import { usdToEur } from "../money";
import type { ChatChunk, LlmOpts, LlmProvider, Msg } from "../types";

/** USD per million tokens (Claude API pricing, checked 2026-11-28). */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};
const FALLBACK_PRICE = PRICES["claude-opus-5-5"] as {
  input: number;
  output: number;
  cacheRead: number;
};

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

export function costUsd(model: string, u: TokenUsage): number {
  const p = PRICES[model] ?? FALLBACK_PRICE;
  const cacheWrite = (u.cache_creation_input_tokens ?? 0) * p.input * 1.25;
  const cacheRead = (u.cache_read_input_tokens ?? 0) * p.cacheRead;
  return (u.input_tokens * p.input + u.output_tokens * p.output + cacheWrite + cacheRead) / 1e6;
}

/** Thrown when the model's JSON doesn't match the schema; carries a short, content-free summary. */
export class StructuredOutputError extends Error {
  constructor(readonly issues: string) {
    super("Structured output failed validation");
    this.name = "StructuredOutputError";
  }
}

function toPipelineError(err: unknown): unknown {
  if (err instanceof PipelineError || err instanceof StructuredOutputError) return err;
  if (err instanceof Anthropic.APIConnectionError) {
    return new PipelineError("retryable", "Anthropic: connection error", { cause: err });
  }
  if (err instanceof Anthropic.APIError && typeof err.status === "number") {
    const kind =
      err.status === 401 || err.status === 403 ? "fatal" : classifyHttpStatus(err.status);
    return new PipelineError(kind, `Anthropic request failed with HTTP ${err.status}`, {
      cause: err,
    });
  }
  return err;
}

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export interface AnthropicOptions {
  apiKey: string;
  model: string;
  usdToEurRate: number;
  client?: Anthropic;
}

export class AnthropicLlmProvider implements LlmProvider {
  readonly id = "anthropic";
  private readonly client: Anthropic;

  constructor(private readonly opts: AnthropicOptions) {
    this.client = opts.client ?? new Anthropic({ apiKey: opts.apiKey });
  }

  get model() {
    return this.opts.model;
  }

  private split(messages: Msg[]) {
    const system = messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n\n");
    const turns = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
    return {
      // The system prompt is stable per user, so it is cached across recordings.
      system: system
        ? [{ type: "text" as const, text: system, cache_control: { type: "ephemeral" as const } }]
        : undefined,
      turns,
    };
  }

  private usage(model: string, totals: TokenUsage) {
    return {
      units: totals.input_tokens + totals.output_tokens,
      unit: "tokens" as const,
      costEur: usdToEur(costUsd(model, totals), this.opts.usdToEurRate),
    };
  }

  /**
   * One request with JSON output constrained to the schema, validated with Zod.
   * If validation fails it retries once with the validation error (CLAUDE.md → Salidas del LLM);
   * a second failure throws a fatal PipelineError.
   */
  async generateStructured<T>(schema: ZodType<T>, messages: Msg[], opts: LlmOpts = {}) {
    const model = opts.model ?? this.opts.model;
    const { system, turns } = this.split(messages);
    const totals: TokenUsage = {
      input_tokens: 0,
      output_tokens: 0,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    };
    let conversation = turns;
    const format = betaZodOutputFormat(schema);

    for (let attempt = 1; attempt <= 2; attempt++) {
      // create() (not parse()): we validate ourselves so a mismatch can be retried once and
      // no SDK error message carrying model output can reach the logs.
      const response = await this.client.beta.messages
        .create({
          model,
          max_tokens: opts.maxTokens ?? 16000,
          betas: [FALLBACK_BETA],
          // If a safety classifier declines, the API retries on a fallback model server-side.
          fallbacks: "default",
          ...(system ? { system } : {}),
          messages: conversation,
          output_config: { format },
        })
        .catch((err: unknown) => {
          throw toPipelineError(err);
        });

      totals.input_tokens += response.usage.input_tokens;
      totals.output_tokens += response.usage.output_tokens;
      totals.cache_creation_input_tokens =
        (totals.cache_creation_input_tokens ?? 0) +
        (response.usage.cache_creation_input_tokens ?? 0);
      totals.cache_read_input_tokens =
        (totals.cache_read_input_tokens ?? 0) + (response.usage.cache_read_input_tokens ?? 0);

      if (response.stop_reason === "refusal") {
        throw new PipelineError("fatal", "Anthropic declined the request (refusal)");
      }
      if (response.stop_reason === "max_tokens") {
        throw new PipelineError("fatal", "Anthropic output hit max_tokens");
      }

      const text = response.content
        .map((b) => (b.type === "text" ? b.text : ""))
        .join("")
        .trim();
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
      const result = schema.safeParse(json);
      if (result.success) return { data: result.data, usage: this.usage(model, totals) };

      const issues = result.error.issues
        .slice(0, 10)
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("\n");
      if (attempt === 2) {
        throw new PipelineError("fatal", "Analysis did not match the schema after one retry", {
          cause: new StructuredOutputError(issues),
        });
      }
      conversation = [
        ...turns,
        { role: "assistant", content: text || "{}" },
        {
          role: "user",
          content: `Tu respuesta anterior no cumplía el esquema. Errores:\n${issues}\nDevuelve el objeto completo corregido.`,
        },
      ];
    }
    throw new PipelineError("fatal", "unreachable");
  }

  async *chat(messages: Msg[], opts: LlmOpts = {}): AsyncIterable<ChatChunk> {
    const model = opts.model ?? this.opts.model;
    const { system, turns } = this.split(messages);
    const stream = this.client.messages.stream({
      model,
      max_tokens: opts.maxTokens ?? 16000,
      ...(system ? { system } : {}),
      messages: turns,
    });
    try {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield { type: "text", text: event.delta.text };
        }
      }
      const final = await stream.finalMessage();
      yield { type: "done", usage: this.usage(model, final.usage) };
    } catch (err) {
      throw toPipelineError(err);
    }
  }
}

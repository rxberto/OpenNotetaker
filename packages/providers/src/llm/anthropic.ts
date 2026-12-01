import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { classifyHttpStatus, PipelineError } from "@opennotetaker/core";
import type { ZodType } from "zod";
import { usdToEur } from "../money";
import type { ChatChunk, LlmOpts, LlmProvider, Msg } from "../types";

/**
 * USD per million tokens (Claude API pricing, checked 2026-11-29). Includes the models a
 * server-side fallback can switch to (Sonnet 5.5 → Sonnet 5), because each response is priced
 * with the model that actually served it.
 */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

/** Exact id first, then the longest known prefix (dated ids like `claude-sonnet-5-5-2026…`). */
function priceFor(model: string) {
  if (PRICES[model]) return PRICES[model];
  const key = Object.keys(PRICES)
    .filter((k) => model.startsWith(`${k}-`))
    .sort((a, b) => b.length - a.length)[0];
  return key ? PRICES[key] : undefined;
}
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
  const p = priceFor(model) ?? FALLBACK_PRICE;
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
    // 4xx messages describe the request (a parameter, a limit), never the conversation, so
    // they are safe to surface and turn "HTTP 400" into something actionable.
    const detail = err.status >= 400 && err.status < 500 ? apiMessage(err) : "";
    return new PipelineError(
      kind,
      `Anthropic request failed with HTTP ${err.status}${detail ? `: ${detail}` : ""}`,
      { cause: err },
    );
  }
  return err;
}

function apiMessage(err: InstanceType<typeof Anthropic.APIError>): string {
  const body = err.error as { error?: { message?: unknown } } | undefined;
  const msg = typeof body?.error?.message === "string" ? body.error.message : "";
  return msg.replace(/\s+/g, " ").trim().slice(0, 200);
}

/**
 * Structured outputs compile the JSON Schema into a decoding grammar, and large schemas (the
 * full meeting analysis) exceed the API's grammar limit with a 400. Those schemas fall back to
 * "JSON by instructions": the schema goes into the (cached) system prompt and Zod validates the
 * answer, with the same corrective retry. Remembered per schema for the life of the process.
 */
const GRAMMAR_TOO_LARGE = new WeakSet<object>();

function isGrammarTooLarge(err: unknown): boolean {
  return (
    err instanceof Anthropic.APIError &&
    err.status === 400 &&
    /grammar is too large|schema is too complex/i.test(apiMessage(err))
  );
}

/**
 * The model's JSON, tolerating a code fence or stray text around the object: it's whatever lies
 * between the first "{" and the last "}" (no regex, so no ReDoS on adversarial whitespace).
 */
export function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

const jsonInstructions = (schema: unknown) =>
  `Formato de salida: responde ÚNICAMENTE con un objeto JSON válido, sin texto antes ni después y sin bloques de código, que cumpla exactamente este JSON Schema (todas las claves obligatorias, null donde se permita):\n${JSON.stringify(schema)}`;

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/**
 * Claude Sonnet 5.5 thinks by default at effort "high". Extracting tasks, deadlines and a
 * summary (or answering from a transcript) doesn't need that much reasoning: "medium" keeps
 * the quality and cuts thinking tokens, cost and latency.
 */
const DEFAULT_EFFORT = "medium" as const;
/** Thinking counts toward max_tokens: leave room for a long meeting (you pay only what's used). */
const STRUCTURED_MAX_TOKENS = 32000;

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

  private usage(totals: TokenUsage, usd: number) {
    return {
      units: totals.input_tokens + totals.output_tokens,
      unit: "tokens" as const,
      costEur: usdToEur(usd, this.opts.usdToEurRate),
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
    let usd = 0;
    const totals: TokenUsage = {
      input_tokens: 0,
      output_tokens: 0,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 0,
    };
    let conversation = turns;
    const format = betaZodOutputFormat(schema);
    let constrained = !GRAMMAR_TOO_LARGE.has(schema);
    const systemFor = (useConstrained: boolean) => {
      if (useConstrained) return system;
      const text = [system?.[0]?.text, jsonInstructions(format.schema)]
        .filter(Boolean)
        .join("\n\n");
      return [{ type: "text" as const, text, cache_control: { type: "ephemeral" as const } }];
    };
    // Streamed (the SDK requires it for long outputs) and collected with finalMessage(); not
    // parse(): we validate ourselves so a mismatch can be retried once and no SDK error message
    // carrying model output can reach the logs.
    const request = (useConstrained: boolean) =>
      this.client.beta.messages
        .stream({
          model,
          max_tokens: opts.maxTokens ?? STRUCTURED_MAX_TOKENS,
          betas: [FALLBACK_BETA],
          // If a safety classifier declines, the API retries on a fallback model server-side.
          fallbacks: "default",
          system: systemFor(useConstrained),
          messages: conversation,
          output_config: {
            effort: opts.effort ?? DEFAULT_EFFORT,
            ...(useConstrained ? { format } : {}),
          },
        })
        .finalMessage();

    for (let attempt = 1; attempt <= 2; attempt++) {
      const response = await request(constrained).catch(async (err: unknown) => {
        if (constrained && isGrammarTooLarge(err)) {
          GRAMMAR_TOO_LARGE.add(schema);
          constrained = false;
          return request(false).catch((e: unknown) => {
            throw toPipelineError(e);
          });
        }
        throw toPipelineError(err);
      });

      // Billed tokens of THIS response, priced with the model that served it (a server-side
      // fallback may have answered instead of the requested model).
      usd += costUsd(response.model || model, response.usage);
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
      const result = schema.safeParse(extractJson(text));
      if (result.success) return { data: result.data, usage: this.usage(totals, usd) };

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

  /** One image + a question → plain text (photos of slides placed on the timeline). */
  async describeImage(
    image: { data: Buffer; mime: "image/jpeg" | "image/png" },
    messages: Msg[],
    opts: LlmOpts = {},
  ) {
    const model = opts.model ?? this.opts.model;
    const { system, turns } = this.split(messages);
    const last = turns.pop();
    const response = await this.client.messages
      .create({
        model,
        max_tokens: opts.maxTokens ?? 2000,
        ...(system ? { system } : {}),
        messages: [
          ...turns,
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: image.mime,
                  data: image.data.toString("base64"),
                },
              },
              { type: "text", text: last?.content ?? "" },
            ],
          },
        ],
        output_config: { effort: opts.effort ?? "low" },
      })
      .catch((err: unknown) => {
        throw toPipelineError(err);
      });
    if (response.stop_reason === "refusal") {
      throw new PipelineError("fatal", "Anthropic declined the request (refusal)");
    }
    const text = response.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    return {
      text,
      usage: this.usage(response.usage, costUsd(response.model || model, response.usage)),
    };
  }

  async *chat(messages: Msg[], opts: LlmOpts = {}): AsyncIterable<ChatChunk> {
    const model = opts.model ?? this.opts.model;
    const { system, turns } = this.split(messages);
    const stream = this.client.messages.stream({
      model,
      max_tokens: opts.maxTokens ?? 16000,
      ...(system ? { system } : {}),
      messages: turns,
      output_config: { effort: opts.effort ?? DEFAULT_EFFORT },
    });
    try {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield { type: "text", text: event.delta.text };
        }
      }
      const final = await stream.finalMessage();
      yield {
        type: "done",
        usage: this.usage(final.usage, costUsd(final.model || model, final.usage)),
      };
    } catch (err) {
      throw toPipelineError(err);
    }
  }
}

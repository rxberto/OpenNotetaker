import Anthropic from "@anthropic-ai/sdk";
import { PipelineError } from "@opennotetaker/core";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AnthropicLlmProvider, costUsd, extractJson } from "./anthropic";

const Schema = z.object({ title: z.string(), count: z.number() });

function message(text: string, stop_reason = "end_turn") {
  return {
    content: [{ type: "text", text }],
    stop_reason,
    usage: {
      input_tokens: 1000,
      output_tokens: 200,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 500,
    },
  };
}

/** The adapter streams and collects with finalMessage(); `create` records each request body. */
function streamingClient(create: (body: unknown) => Promise<unknown>) {
  const stream = (body: unknown) => ({ finalMessage: () => create(body) });
  return { beta: { messages: { stream } } } as unknown as Anthropic;
}

function provider(...responses: unknown[]) {
  const create = vi.fn();
  for (const r of responses) create.mockResolvedValueOnce(r);
  const client = streamingClient(create);
  return {
    create,
    p: new AnthropicLlmProvider({
      apiKey: "x",
      model: "claude-sonnet-5-5",
      usdToEurRate: 1,
      client,
    }),
  };
}

const messages = [
  { role: "system" as const, content: "Eres un analista." },
  { role: "user" as const, content: "Transcripción…" },
];

describe("AnthropicLlmProvider.generateStructured", () => {
  it("returns validated data, caches the system prompt and enables fallbacks", async () => {
    const { p, create } = provider(message('{"title":"Hola","count":2}'));
    const { data, usage } = await p.generateStructured(Schema, messages);
    expect(data).toEqual({ title: "Hola", count: 2 });
    const req = create.mock.calls[0]?.[0];
    expect(req.model).toBe("claude-sonnet-5-5");
    expect(req.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(req.fallbacks).toBe("default");
    expect(req.output_config.format.type).toBe("json_schema");
    expect(req.output_config.effort).toBe("medium");
    expect(req.max_tokens).toBe(32000);
    expect(req.messages).toEqual([{ role: "user", content: "Transcripción…" }]);
    expect(usage.unit).toBe("tokens");
    expect(usage.costEur).toBeCloseTo(costUsd("claude-sonnet-5-5", message("").usage), 9);
  });

  it("retries once with the validation errors, then succeeds", async () => {
    const { p, create } = provider(
      message('{"title":"Hola"}'),
      message('{"title":"Hola","count":1}'),
    );
    const { data, usage } = await p.generateStructured(Schema, messages);
    expect(data.count).toBe(1);
    expect(create).toHaveBeenCalledTimes(2);
    const retry = create.mock.calls[1]?.[0];
    expect(retry.messages.at(-1).content).toContain("count");
    expect(usage.units).toBe(2400); // both attempts are billed
  });

  it("fails fatally after a second invalid answer", async () => {
    const { p } = provider(message("not json"), message('{"title":1}'));
    const err = await p.generateStructured(Schema, messages).catch((e) => e);
    expect(err).toBeInstanceOf(PipelineError);
    expect(err.kind).toBe("fatal");
  });

  it("treats a refusal as fatal", async () => {
    const { p } = provider(message("", "refusal"));
    const err = await p.generateStructured(Schema, messages).catch((e) => e);
    expect(err.kind).toBe("fatal");
  });
});

describe("costUsd", () => {
  it("prices input, output and cache reads for Sonnet 5.5", () => {
    // 1000×2 + 200×10 + 500×0.1 per million
    expect(costUsd("claude-sonnet-5-5", message("").usage)).toBeCloseTo(0.00405, 8);
  });
});

function apiError(status: number, message: string) {
  return new Anthropic.APIError(
    status,
    { type: "error", error: { type: "invalid_request_error", message } },
    message,
    new Headers(),
  );
}

describe("AnthropicLlmProvider: schemas too large for structured outputs", () => {
  const Big = z.object({ title: z.string(), count: z.number() });
  const tooLarge = () =>
    apiError(400, "The compiled grammar is too large, which would cause performance issues.");

  it("falls back to JSON by instructions and remembers it for that schema", async () => {
    const create = vi.fn();
    create.mockRejectedValueOnce(tooLarge());
    create.mockResolvedValueOnce(message('```json\n{"title":"Hola","count":3}\n```'));
    create.mockResolvedValueOnce(message('{"title":"Otra","count":1}'));
    const client = streamingClient(create);
    const p = new AnthropicLlmProvider({ apiKey: "x", model: "m", usdToEurRate: 1, client });

    const first = await p.generateStructured(Big, messages);
    expect(first.data).toEqual({ title: "Hola", count: 3 });
    const fallback = create.mock.calls[1]?.[0];
    expect(fallback.output_config).toEqual({ effort: "medium" });
    expect(fallback.system[0].text).toContain("Eres un analista.");
    expect(fallback.system[0].text).toContain("JSON Schema");
    expect(fallback.system[0].cache_control).toEqual({ type: "ephemeral" });

    // Same schema again: no wasted constrained attempt.
    await p.generateStructured(Big, messages);
    expect(create).toHaveBeenCalledTimes(3);
    expect(create.mock.calls[2]?.[0].output_config.format).toBeUndefined();
  });

  it("surfaces Anthropic's message on other 4xx errors", async () => {
    const create = vi.fn().mockRejectedValue(apiError(400, "max_tokens: must be at most 64000"));
    const client = streamingClient(create);
    const p = new AnthropicLlmProvider({ apiKey: "x", model: "m", usdToEurRate: 1, client });
    const err = await p.generateStructured(Schema, messages).catch((e) => e);
    expect(err).toBeInstanceOf(PipelineError);
    expect(err.message).toBe(
      "Anthropic request failed with HTTP 400: max_tokens: must be at most 64000",
    );
  });
});

describe("extractJson", () => {
  it("reads plain, fenced and wrapped JSON objects", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Aquí tienes:\n{"a":{"b":2}}\nListo.')).toEqual({ a: { b: 2 } });
  });

  it("returns undefined for anything that is not an object", () => {
    expect(extractJson("not json")).toBeUndefined();
    expect(extractJson("{broken")).toBeUndefined();
  });
});

describe("real cost per response", () => {
  it("prices a response with the model that actually served it (server-side fallback)", async () => {
    const served = { ...message('{"title":"Hola","count":2}'), model: "claude-sonnet-5" };
    const { p } = provider(served);
    const { usage } = await p.generateStructured(Schema, messages);
    expect(usage.costEur).toBeCloseTo(costUsd("claude-sonnet-5", served.usage), 9);
    expect(costUsd("claude-sonnet-5", served.usage)).not.toBeCloseTo(
      costUsd("claude-sonnet-5-5", served.usage),
      9,
    );
  });

  it("finds the price of dated model ids by prefix", () => {
    const u = { input_tokens: 1_000_000, output_tokens: 0 };
    expect(costUsd("claude-sonnet-5-5-20261015", u)).toBe(2);
    expect(costUsd("claude-haiku-5-5", u)).toBeCloseTo(0.1, 9);
  });
});

describe("extractJson", () => {
  it("handles fences and stray text, and is fast on huge whitespace", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Aquí está: {"a":{"b":2}} gracias')).toEqual({ a: { b: 2 } });
    expect(extractJson("sin json")).toBeUndefined();
    const t = Date.now();
    expect(extractJson(`${" ".repeat(200_000)}x`)).toBeUndefined();
    expect(Date.now() - t).toBeLessThan(100);
  });
});

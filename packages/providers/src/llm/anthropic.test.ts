import type Anthropic from "@anthropic-ai/sdk";
import { PipelineError } from "@opennotetaker/core";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AnthropicLlmProvider, costUsd } from "./anthropic";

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

function provider(...responses: unknown[]) {
  const create = vi.fn();
  for (const r of responses) create.mockResolvedValueOnce(r);
  const client = { beta: { messages: { create } } } as unknown as Anthropic;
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

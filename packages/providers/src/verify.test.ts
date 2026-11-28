import { describe, expect, it, vi } from "vitest";
import { verifyProviderKey } from "./verify";

const respond = (status: number, body: unknown = {}) =>
  vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );

describe("verifyProviderKey", () => {
  it("accepts a valid Mistral key and sends it as Bearer", async () => {
    const f = respond(200, { data: [] });
    expect(await verifyProviderKey("mistral", "m-key", f as unknown as typeof fetch)).toEqual({
      ok: true,
    });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.mistral.ai/v1/models");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer m-key");
  });

  it("uses xi-api-key for ElevenLabs and maps 401/403", async () => {
    const bad = respond(401);
    expect(await verifyProviderKey("elevenlabs", "xi", bad as unknown as typeof fetch)).toEqual({
      ok: false,
      reason: "invalid_key",
    });
    expect((bad.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toEqual({
      "xi-api-key": "xi",
    });
    const forbidden = respond(403);
    expect(
      await verifyProviderKey("elevenlabs", "xi", forbidden as unknown as typeof fetch),
    ).toEqual({ ok: false, reason: "no_permission" });
  });

  it("verifies Anthropic keys through the SDK", async () => {
    const ok = respond(200, { data: [], has_more: false, first_id: null, last_id: null });
    expect(await verifyProviderKey("anthropic", "sk-ant-x", ok as unknown as typeof fetch)).toEqual(
      { ok: true },
    );
    const bad = respond(401, {
      type: "error",
      error: { type: "authentication_error", message: "invalid x-api-key" },
    });
    expect(
      await verifyProviderKey("anthropic", "sk-ant-x", bad as unknown as typeof fetch),
    ).toEqual({ ok: false, reason: "invalid_key" });
  });

  it("reports network failures as unreachable", async () => {
    const f = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await verifyProviderKey("mistral", "k", f as unknown as typeof fetch)).toEqual({
      ok: false,
      reason: "unreachable",
    });
  });
});

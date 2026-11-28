import Anthropic from "@anthropic-ai/sdk";

export type VerifiableProvider = "anthropic" | "mistral" | "elevenlabs";
export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "invalid_key" | "no_permission" | "unreachable" | "error" };

const TIMEOUT_MS = 10_000;

function fromStatus(status: number): VerifyResult {
  if (status >= 200 && status < 300) return { ok: true };
  if (status === 401) return { ok: false, reason: "invalid_key" };
  if (status === 403) return { ok: false, reason: "no_permission" };
  return { ok: false, reason: "error" };
}

/**
 * Checks an API key with a free, read-only call (list models). Never logs the key or the
 * response body; only the outcome is returned.
 */
export async function verifyProviderKey(
  provider: VerifiableProvider,
  apiKey: string,
  doFetch: typeof fetch = fetch,
): Promise<VerifyResult> {
  try {
    if (provider === "anthropic") {
      const client = new Anthropic({ apiKey, maxRetries: 0, timeout: TIMEOUT_MS, fetch: doFetch });
      await client.models.list({ limit: 1 });
      return { ok: true };
    }
    const req: { url: string; headers: Record<string, string> } =
      provider === "mistral"
        ? {
            url: "https://api.mistral.ai/v1/models",
            headers: { Authorization: `Bearer ${apiKey}` },
          }
        : { url: "https://api.elevenlabs.io/v1/models", headers: { "xi-api-key": apiKey } };
    const init: RequestInit = { headers: req.headers, signal: AbortSignal.timeout(TIMEOUT_MS) };
    const res = await doFetch(req.url, init);
    return fromStatus(res.status);
  } catch (err) {
    if (err instanceof Anthropic.APIError && typeof err.status === "number")
      return fromStatus(err.status);
    return { ok: false, reason: "unreachable" };
  }
}

/**
 * Speech-to-text list prices, in ONE place: the adapters bill with them and the web shows
 * estimates with them, so a "re-transcribe" label never disagrees with what gets billed.
 *
 * - Mistral (docs.mistral.ai/inference/pricing, checked 2026-11-30): USD per minute of audio.
 *   Unknown models fall back to the Small price so costs are never under-reported.
 * - ElevenLabs Scribe (elevenlabs.io/pricing/api, checked 2026-11-30): USD per hour, billed per
 *   second; keyterms (the glossary) add a surcharge per hour.
 */
export type SttProviderId = "mistral" | "elevenlabs";

const MISTRAL_USD_PER_MINUTE: Record<string, number> = {
  "voxtral-mini-transcribe": 0.0035,
  "voxtral-small-transcribe": 0.004,
};
const MISTRAL_FALLBACK_USD_PER_MINUTE = 0.004;

export const ELEVENLABS_USD_PER_HOUR = 0.2;
export const ELEVENLABS_KEYTERMS_USD_PER_HOUR = 0.05;

export function mistralUsdPerMinute(model: string): number {
  return (
    Object.entries(MISTRAL_USD_PER_MINUTE).find(([prefix]) => model.startsWith(prefix))?.[1] ??
    MISTRAL_FALLBACK_USD_PER_MINUTE
  );
}

/** List price in USD for `seconds` of audio with this provider/model. */
export function estimateSttUsd(
  provider: SttProviderId | string,
  model: string,
  seconds: number,
  opts: { glossary?: boolean } = {},
): number {
  const s = Math.max(0, seconds);
  if (provider === "elevenlabs") {
    const perHour =
      ELEVENLABS_USD_PER_HOUR + (opts.glossary ? ELEVENLABS_KEYTERMS_USD_PER_HOUR : 0);
    return (s / 3600) * perHour;
  }
  if (provider === "mistral") return (s / 60) * mistralUsdPerMinute(model);
  return 0;
}

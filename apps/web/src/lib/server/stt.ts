import "server-only";
import { ENV_KEY_FOR, schema } from "@opennotetaker/db";
import { getDb } from "@/lib/db";

export type SttProviderId = "mistral" | "elevenlabs";
export const STT_PROVIDERS: SttProviderId[] = ["mistral", "elevenlabs"];

/** Approximate list price (USD per hour of audio) to show before a paid re-transcription. */
export const STT_USD_PER_HOUR: Record<SttProviderId, number> = { mistral: 0.24, elevenlabs: 0.2 };

/** Speech-to-text providers with a key (env or Settings). */
export async function availableSttProviders(): Promise<SttProviderId[]> {
  const rows = await getDb()
    .select({ provider: schema.providerCredentials.provider })
    .from(schema.providerCredentials);
  return STT_PROVIDERS.filter(
    (p) => !!process.env[ENV_KEY_FOR[p]] || rows.some((r) => r.provider === p),
  );
}

export async function sttProviderAvailable(p: SttProviderId) {
  return (await availableSttProviders()).includes(p);
}

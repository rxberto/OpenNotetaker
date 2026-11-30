import "server-only";
import { ENV_KEY_FOR, latestUsdToEur, schema } from "@opennotetaker/db";
import { estimateSttUsd } from "@opennotetaker/providers";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";

export type SttProviderId = "mistral" | "elevenlabs";
export const STT_PROVIDERS: SttProviderId[] = ["mistral", "elevenlabs"];

/**
 * EUR the worker will bill for re-transcribing `durationS` seconds with `provider`: the same
 * price table the adapters use, the configured model, and the ElevenLabs keyterms surcharge
 * when the user has a glossary.
 */
export async function retranscribeEstimateEur(
  provider: SttProviderId,
  durationS: number,
  userId: string,
): Promise<number> {
  const db = getDb();
  const [settings, user, rate] = await Promise.all([
    db.query.aiSettings.findFirst({ where: eq(schema.aiSettings.id, 1) }),
    db.query.userSettings.findFirst({
      where: eq(schema.userSettings.userId, userId),
      columns: { glossary: true },
    }),
    latestUsdToEur(db, Number(process.env.USD_TO_EUR) || 0.9),
  ]);
  // Unknown model ("" when it isn't the main provider): the price table uses its safe default.
  const model = settings?.transcriptionProvider === provider ? settings.transcriptionModel : "";
  const usd = estimateSttUsd(provider, model, durationS, {
    glossary: (user?.glossary.length ?? 0) > 0,
  });
  return usd * rate;
}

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

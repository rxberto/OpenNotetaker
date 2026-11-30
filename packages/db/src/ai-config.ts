import {
  decryptSecret,
  encryptSecret,
  openSecret,
  sealSecret,
  secretFingerprint,
  secretHint,
} from "@opennotetaker/core";
import { and, eq, gte, inArray, isNotNull, lt, sum } from "drizzle-orm";
import { BILLING_PROVIDERS, billingContext, realAnthropicSpend } from "./billing";
import type { Db } from "./client";
import { resealIntegrations } from "./integrations";
import * as schema from "./schema";

export type AiProviderName = (typeof schema.aiProvider.enumValues)[number];
export type KeySource = "env" | "settings" | null;

/** Env var names that, when set, override the key stored in Settings ("managed by the server"). */
export const ENV_KEY_FOR: Record<AiProviderName, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  mistral: "MISTRAL_API_KEY",
  elevenlabs: "ELEVENLABS_API_KEY",
};

export const credentialContext = (provider: AiProviderName) => `provider:${provider}`;

export interface ResolvedProvider {
  provider: AiProviderName;
  model: string;
  apiKey: string | null;
  source: KeySource;
}

export type TranscriptionMode = "single" | "hybrid";

export interface AiConfig {
  llm: ResolvedProvider;
  transcription: ResolvedProvider;
  /**
   * The other speech-to-text provider, only when it has a key (hybrid mode uses it for long
   * audio and as failover). null otherwise.
   */
  transcriptionSecondary: ResolvedProvider | null;
  /** Effective mode: "hybrid" only if chosen in Settings AND the secondary is available. */
  transcriptionMode: TranscriptionMode;
  monthlyBudgetEur: number | null;
}

type EnvLike = Record<string, string | undefined>;

export interface AiDefaults {
  llmProvider: AiProviderName;
  llmModel: string;
  transcriptionProvider: AiProviderName;
  transcriptionModel: string;
  /** Recommended model per speech-to-text provider, for the secondary one. */
  transcriptionModels?: Partial<Record<AiProviderName, string>>;
}

/** The two speech-to-text providers that can back each other up. */
const STT_PAIR: Partial<Record<AiProviderName, AiProviderName>> = {
  mistral: "elevenlabs",
  elevenlabs: "mistral",
};

async function keyFor(db: Db, provider: AiProviderName, env: EnvLike, masterKey: string) {
  const fromEnv = env[ENV_KEY_FOR[provider]];
  if (fromEnv) return { apiKey: fromEnv, source: "env" as const };
  const row = await db.query.providerCredentials.findFirst({
    where: eq(schema.providerCredentials.provider, provider),
  });
  if (!row) return { apiKey: null, source: null };
  return {
    apiKey: openSecret(row.sealedKey, masterKey, credentialContext(provider)),
    source: "settings" as const,
  };
}

/**
 * Which provider, model and key to use right now. Provider/model come from Settings (if an
 * admin saved them) or the env defaults; keys from env (precedence) or the encrypted store.
 * Decrypted keys only live in memory for the duration of the call that needs them.
 */
export async function resolveAiConfig(
  db: Db,
  env: EnvLike,
  masterKey: string,
  defaults: AiDefaults,
): Promise<AiConfig> {
  const settings = await db.query.aiSettings.findFirst({ where: eq(schema.aiSettings.id, 1) });
  const llmProvider = settings?.llmProvider ?? defaults.llmProvider;
  const transcriptionProvider = settings?.transcriptionProvider ?? defaults.transcriptionProvider;
  const [llmKey, sttKey] = await Promise.all([
    keyFor(db, llmProvider, env, masterKey),
    keyFor(db, transcriptionProvider, env, masterKey),
  ]);
  const other = STT_PAIR[transcriptionProvider];
  const otherModel = other ? defaults.transcriptionModels?.[other] : undefined;
  const otherKey = other && otherModel ? await keyFor(db, other, env, masterKey) : null;
  const transcriptionSecondary =
    other && otherModel && otherKey?.apiKey
      ? { provider: other, model: otherModel, ...otherKey }
      : null;
  return {
    llm: { provider: llmProvider, model: settings?.llmModel ?? defaults.llmModel, ...llmKey },
    transcription: {
      provider: transcriptionProvider,
      model: settings?.transcriptionModel ?? defaults.transcriptionModel,
      ...sttKey,
    },
    transcriptionSecondary,
    transcriptionMode:
      settings?.transcriptionMode === "hybrid" && transcriptionSecondary && sttKey.apiKey
        ? "hybrid"
        : "single",
    monthlyBudgetEur: settings?.monthlyBudgetEur ?? null,
  };
}

/** Stores (or replaces) a provider key, envelope-encrypted, and records it in the audit log. */
export async function saveProviderKey(
  db: Db,
  provider: AiProviderName,
  apiKey: string,
  masterKey: string,
  userId: string,
) {
  const values = {
    provider,
    sealedKey: sealSecret(apiKey, masterKey, credentialContext(provider)),
    hint: secretHint(apiKey),
    fingerprint: secretFingerprint(apiKey),
    updatedBy: userId,
    lastVerifiedAt: null,
    lastVerifiedOk: null,
  };
  await db.transaction(async (tx) => {
    await tx
      .insert(schema.providerCredentials)
      .values(values)
      .onConflictDoUpdate({ target: schema.providerCredentials.provider, set: values });
    await tx
      .insert(schema.auditLog)
      .values({ userId, action: "provider_key.saved", target: `${provider} ${values.hint}` });
  });
}

export async function deleteProviderKey(db: Db, provider: AiProviderName, userId: string) {
  await db.transaction(async (tx) => {
    await tx
      .delete(schema.providerCredentials)
      .where(eq(schema.providerCredentials.provider, provider));
    await tx
      .insert(schema.auditLog)
      .values({ userId, action: "provider_key.deleted", target: provider });
  });
}

/** Re-encrypts every stored key with a new master key (rotation). */
export async function rotateMasterKey(db: Db, oldKey: string, newKey: string) {
  const rows = await db.query.providerCredentials.findMany();
  const instanceSecrets = await db.query.appSecrets.findMany();
  await db.transaction(async (tx) => {
    for (const secret of instanceSecrets) {
      // OAuth clients are sealed (envelope + context); the rest use plain AES-GCM.
      const value = secret.key.startsWith("oauth_client:")
        ? sealSecret(openSecret(secret.value, oldKey, secret.key), newKey, secret.key)
        : encryptSecret(decryptSecret(secret.value, oldKey), newKey);
      await tx
        .update(schema.appSecrets)
        .set({ value })
        .where(eq(schema.appSecrets.key, secret.key));
    }
    const integrations = await resealIntegrations(tx, oldKey, newKey);
    for (const provider of BILLING_PROVIDERS) {
      const source = await tx.query.billingSources.findFirst({
        where: eq(schema.billingSources.provider, provider),
      });
      if (!source) continue;
      const ctx = billingContext(provider);
      await tx
        .update(schema.billingSources)
        .set({
          sealedAdminKey: sealSecret(openSecret(source.sealedAdminKey, oldKey, ctx), newKey, ctx),
        })
        .where(eq(schema.billingSources.provider, provider));
    }
    // Users' own voiceprints (biometric, opt-in) are sealed per user.
    const voiceprints = await tx
      .select({ userId: schema.userSettings.userId, voiceprint: schema.userSettings.voiceprint })
      .from(schema.userSettings)
      .where(isNotNull(schema.userSettings.voiceprint));
    for (const v of voiceprints) {
      const ctx = `voice:${v.userId}`;
      await tx
        .update(schema.userSettings)
        .set({
          voiceprint: sealSecret(openSecret(v.voiceprint as string, oldKey, ctx), newKey, ctx),
        })
        .where(eq(schema.userSettings.userId, v.userId));
    }
    for (const row of rows) {
      const ctx = credentialContext(row.provider);
      const plain = openSecret(row.sealedKey, oldKey, ctx);
      await tx
        .update(schema.providerCredentials)
        .set({ sealedKey: sealSecret(plain, newKey, ctx) })
        .where(eq(schema.providerCredentials.provider, row.provider));
    }
    await tx.insert(schema.auditLog).values({
      action: "master_key.rotated",
      target: `${rows.length} keys, ${instanceSecrets.length} instance secrets, ${integrations} integrations`,
    });
  });
  return rows.length;
}

/**
 * Speech-to-text requests that may have been billed without bringing back a transcript
 * (timeouts, dropped connections, unreadable answers, a worker stopped mid-request), at list
 * price. The ledger only has successful calls, so this is shown and capped separately.
 */
export async function unconfirmedSttSpendEur(
  db: Db,
  from: Date,
  to?: Date,
  userId?: string,
): Promise<number> {
  const A = schema.sttAttempts;
  const [row] = await db
    .select({ total: sum(A.estimatedCostEur) })
    .from(A)
    .where(
      and(
        inArray(A.status, ["started", "lost"]),
        gte(A.createdAt, from),
        to ? lt(A.createdAt, to) : undefined,
        userId ? eq(A.userId, userId) : undefined,
      ),
    );
  return Number(row?.total ?? 0);
}

/**
 * EUR spent across the instance since the start of the current UTC month. When the real
 * Anthropic billing is connected, its billed figure replaces our estimate for the days it covers.
 * Possibly-billed failed transcription requests count too: the cap errs on the safe side.
 */
export async function monthSpendEur(db: Db, now = new Date(), fallbackRate = 0.9): Promise<number> {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [row] = await db
    .select({ total: sum(schema.usageLedger.costEur) })
    .from(schema.usageLedger)
    .where(gte(schema.usageLedger.createdAt, monthStart));
  const ledger = Number(row?.total ?? 0);
  const real = await realAnthropicSpend(db, monthStart, now, fallbackRate);
  const unconfirmed = await unconfirmedSttSpendEur(db, monthStart);
  return (real ? ledger - real.replacedEstimateEur + real.billedEur : ledger) + unconfirmed;
}

/** null when within budget (or no cap); otherwise how much was spent of which cap. */
export async function budgetExceeded(db: Db): Promise<{ spent: number; cap: number } | null> {
  const settings = await db.query.aiSettings.findFirst({ where: eq(schema.aiSettings.id, 1) });
  const cap = settings?.monthlyBudgetEur;
  if (cap == null) return null;
  const spent = await monthSpendEur(db);
  return spent >= cap ? { spent, cap } : null;
}

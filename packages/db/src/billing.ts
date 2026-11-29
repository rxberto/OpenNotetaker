import { openSecret, sealSecret, secretHint } from "@opennotetaker/core";
import { and, desc, eq, gte, lt, sum } from "drizzle-orm";
import type { Db } from "./client";
import * as schema from "./schema";

/**
 * Real spend: what the provider actually billed, when it tells us. Today that is Anthropic
 * (Admin API key, read-only). Mistral and ElevenLabs bill per audio second and report the
 * billed seconds on every response, which the ledger already records × their official price.
 */
export const BILLING_PROVIDERS = ["anthropic"] as const;
export type BillingProvider = (typeof BILLING_PROVIDERS)[number];
export const billingContext = (provider: BillingProvider) => `billing:${provider}`;

export async function saveBillingKey(
  db: Db,
  provider: BillingProvider,
  adminKey: string,
  masterKey: string,
  userId: string,
) {
  const values = {
    provider,
    sealedAdminKey: sealSecret(adminKey, masterKey, billingContext(provider)),
    hint: secretHint(adminKey),
    apiKeyId: null,
    apiKeyName: null,
    lastSyncAt: null,
    lastSyncOk: null,
    lastError: null,
    dataRefreshedAt: null,
    updatedBy: userId,
  };
  await db.transaction(async (tx) => {
    await tx
      .insert(schema.billingSources)
      .values(values)
      .onConflictDoUpdate({ target: schema.billingSources.provider, set: values });
    // Old figures may belong to another organization: start clean.
    await tx.delete(schema.billingDays).where(eq(schema.billingDays.provider, provider));
    await tx
      .insert(schema.auditLog)
      .values({ userId, action: "billing_key.saved", target: `${provider} ${values.hint}` });
  });
}

export async function deleteBillingKey(db: Db, provider: BillingProvider, userId: string) {
  await db.transaction(async (tx) => {
    await tx.delete(schema.billingSources).where(eq(schema.billingSources.provider, provider));
    await tx.delete(schema.billingDays).where(eq(schema.billingDays.provider, provider));
    await tx
      .insert(schema.auditLog)
      .values({ userId, action: "billing_key.deleted", target: provider });
  });
}

export async function openBillingKey(db: Db, provider: BillingProvider, masterKey: string) {
  const row = await db.query.billingSources.findFirst({
    where: eq(schema.billingSources.provider, provider),
  });
  if (!row) return null;
  return { row, adminKey: openSecret(row.sealedAdminKey, masterKey, billingContext(provider)) };
}

/** Latest ECB USD→EUR rate, or the configured fallback. */
export async function latestUsdToEur(db: Db, fallback: number): Promise<number> {
  const row = await db.query.fxRates.findFirst({ orderBy: desc(schema.fxRates.day) });
  return row?.usdToEur ?? fallback;
}

const startOfUtcDay = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export interface RealSpend {
  /** Billed data covers [from, coveredUntil); after that we still estimate. */
  coveredUntil: Date | null;
  /** Anthropic's billed spend in the covered part, in EUR (ECB rate of each day). */
  billedEur: number;
  /** Ledger estimate for the same provider and period, which the billed figure replaces. */
  replacedEstimateEur: number;
}

/**
 * Billed Anthropic spend for [from, to), limited to complete days the provider has reported.
 * null when no billing source is connected or nothing has been synced yet.
 */
export async function realAnthropicSpend(
  db: Db,
  from: Date,
  to: Date,
  fallbackRate: number,
): Promise<RealSpend | null> {
  const source = await db.query.billingSources.findFirst({
    where: eq(schema.billingSources.provider, "anthropic"),
  });
  if (!source?.dataRefreshedAt) return null;
  const coveredUntil = new Date(
    Math.min(startOfUtcDay(source.dataRefreshedAt).getTime(), to.getTime()),
  );
  if (coveredUntil <= from) return { coveredUntil, billedEur: 0, replacedEstimateEur: 0 };

  const [days, rates, replaced] = await Promise.all([
    db.query.billingDays.findMany({
      where: and(
        eq(schema.billingDays.provider, "anthropic"),
        gte(schema.billingDays.day, isoDay(from)),
        lt(schema.billingDays.day, isoDay(coveredUntil)),
      ),
    }),
    db.query.fxRates.findMany({ orderBy: schema.fxRates.day }),
    db
      .select({ total: sum(schema.usageLedger.costEur) })
      .from(schema.usageLedger)
      .where(
        and(
          eq(schema.usageLedger.provider, "anthropic"),
          gte(schema.usageLedger.createdAt, from),
          lt(schema.usageLedger.createdAt, coveredUntil),
        ),
      ),
  ]);
  const rateOn = (day: string) => {
    let rate = fallbackRate;
    for (const r of rates) {
      if (r.day <= day) rate = r.usdToEur;
      else break;
    }
    return rate;
  };
  const billedEur = days.reduce((acc, d) => acc + d.amountUsd * rateOn(d.day), 0);
  return {
    coveredUntil,
    billedEur: Math.round(billedEur * 1e6) / 1e6,
    replacedEstimateEur: Number(replaced[0]?.total ?? 0),
  };
}

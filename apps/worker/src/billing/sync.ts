import { openBillingKey, schema } from "@opennotetaker/db";
import {
  adminClient,
  billingErrorReason,
  fetchDailyCost,
  fetchEcbUsdToEur,
  findApiKeyByHint,
} from "@opennotetaker/providers";
import { eq } from "drizzle-orm";
import type { PipelineContext } from "../pipeline/context";

type Ctx = Pick<PipelineContext, "db" | "env" | "log">;

export interface SyncDeps {
  fetch?: typeof fetch;
  now?: Date;
}

/**
 * 1) Stores today's ECB USD→EUR rate. 2) If an Anthropic Admin API key is connected, finds the
 * API key OpenNotetaker uses and stores its billed spend per day (previous + current month, so
 * late revisions are picked up). Never logs amounts with content; only ids, counts and reasons.
 */
export async function syncBilling(ctx: Ctx, deps: SyncDeps = {}): Promise<void> {
  const { db, env, log } = ctx;
  const now = deps.now ?? new Date();

  if (env.AI_PROVIDERS !== "fixtures") {
    try {
      const fx = await fetchEcbUsdToEur(deps.fetch);
      await db
        .insert(schema.fxRates)
        .values({ day: fx.day, usdToEur: fx.usdToEur, source: "ecb" })
        .onConflictDoUpdate({
          target: schema.fxRates.day,
          set: { usdToEur: fx.usdToEur, fetchedAt: now },
        });
    } catch (err) {
      log.warn({ err: { message: (err as Error).message } }, "ECB rate not updated");
    }
  }

  const opened = await openBillingKey(db, "anthropic", env.APP_ENCRYPTION_KEY);
  if (!opened) return;
  const client = adminClient(opened.adminKey, deps.fetch);
  try {
    let apiKeyId = opened.row.apiKeyId;
    let apiKeyName = opened.row.apiKeyName;
    if (!apiKeyId) {
      const last4 = await llmKeyLast4(ctx);
      const match = last4 ? await findApiKeyByHint(client, last4) : null;
      if (!match) throw new BillingSyncError("api_key_not_found");
      apiKeyId = match.id;
      apiKeyName = match.name;
    }
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const billed = await fetchDailyCost(client, apiKeyId, from, now);
    await db.transaction(async (tx) => {
      for (const d of billed.days) {
        await tx
          .insert(schema.billingDays)
          .values({ provider: "anthropic", ...d })
          .onConflictDoUpdate({
            target: [schema.billingDays.provider, schema.billingDays.day],
            set: { amountUsd: d.amountUsd, listAmountUsd: d.listAmountUsd, fetchedAt: now },
          });
      }
      await tx
        .update(schema.billingSources)
        .set({
          apiKeyId,
          apiKeyName,
          lastSyncAt: now,
          lastSyncOk: true,
          lastError: null,
          dataRefreshedAt: billed.dataRefreshedAt ? new Date(billed.dataRefreshedAt) : null,
        })
        .where(eq(schema.billingSources.provider, "anthropic"));
    });
    log.info({ days: billed.days.length, refreshed: billed.dataRefreshedAt }, "billing synced");
  } catch (err) {
    const reason = err instanceof BillingSyncError ? err.message : billingErrorReason(err);
    await db
      .update(schema.billingSources)
      .set({ lastSyncAt: now, lastSyncOk: false, lastError: reason })
      .where(eq(schema.billingSources.provider, "anthropic"));
    log.warn({ reason }, "billing sync failed");
  }
}

class BillingSyncError extends Error {}

/** Last 4 characters of the Claude key OpenNotetaker uses (env takes precedence, like the app). */
async function llmKeyLast4({ db }: Ctx): Promise<string | null> {
  const env = process.env.ANTHROPIC_API_KEY?.trim();
  if (env) return env.slice(-4);
  const [row] = await db
    .select({ hint: schema.providerCredentials.hint })
    .from(schema.providerCredentials)
    .where(eq(schema.providerCredentials.provider, "anthropic"));
  return row?.hint ? row.hint.slice(-4) : null;
}

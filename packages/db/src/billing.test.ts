import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { monthSpendEur, rotateMasterKey, unconfirmedSttSpendEur } from "./ai-config";
import { deleteBillingKey, openBillingKey, realAnthropicSpend, saveBillingKey } from "./billing";
import { createDb } from "./client";
import { runMigrations } from "./migrate";
import * as schema from "./schema";

// Integration test: runs only with TEST_DATABASE_URL (see ai-config.test.ts).
const url = process.env.TEST_DATABASE_URL;
const master = randomBytes(32).toString("base64");

describe.skipIf(!url)("real spend (Postgres)", () => {
  const { db, close } = url ? createDb(url, { max: 2 }) : ({} as ReturnType<typeof createDb>);
  let userId = "";
  const now = new Date("2026-11-20T15:00:00Z");

  beforeAll(async () => {
    await runMigrations(url as string);
    await db.execute(
      sql`delete from billing_days; delete from billing_sources; delete from fx_rates; delete from usage_ledger`,
    );
    const [u] = await db
      .insert(schema.users)
      .values({ email: `billing-${Date.now()}@example.com` })
      .returning({ id: schema.users.id });
    userId = u?.id as string;
  });
  afterAll(async () => {
    await db.execute(
      sql`delete from billing_days; delete from billing_sources; delete from fx_rates`,
    );
    await close?.();
  });

  it("stores the admin key sealed and opens it back", async () => {
    await saveBillingKey(db, "anthropic", "sk-ant-admin01-secret-value-1234", master, userId);
    const row = await db.query.billingSources.findFirst();
    expect(row?.sealedAdminKey).not.toContain("secret-value");
    expect(row?.hint).toBe("…1234");
    expect((await openBillingKey(db, "anthropic", master))?.adminKey).toBe(
      "sk-ant-admin01-secret-value-1234",
    );
  });

  it("replaces the estimate with the billed figure for the days Anthropic has reported", async () => {
    const at = (iso: string) => new Date(iso);
    await db.insert(schema.usageLedger).values([
      // Covered days: estimates replaced by the billed amount.
      {
        userId,
        provider: "anthropic",
        kind: "llm",
        units: 1,
        unit: "tokens",
        costEur: 0.5,
        createdAt: at("2026-11-03T10:00:00Z"),
      },
      // After the billed data: still an estimate.
      {
        userId,
        provider: "anthropic",
        kind: "llm",
        units: 1,
        unit: "tokens",
        costEur: 0.2,
        createdAt: at("2026-11-20T09:00:00Z"),
      },
      // Transcription: never replaced (billed seconds × official price).
      {
        userId,
        provider: "mistral",
        kind: "stt",
        units: 60,
        unit: "seconds",
        costEur: 0.1,
        createdAt: at("2026-11-03T10:00:00Z"),
      },
    ]);
    await db.insert(schema.billingDays).values([
      { provider: "anthropic", day: "2026-11-03", amountUsd: 0.4, listAmountUsd: 0.4 },
      { provider: "anthropic", day: "2026-10-31", amountUsd: 9, listAmountUsd: 9 }, // previous month
    ]);
    await db.insert(schema.fxRates).values({ day: "2026-11-01", usdToEur: 0.9, source: "ecb" });
    await db.update(schema.billingSources).set({ dataRefreshedAt: at("2026-11-19T08:00:00Z") });

    const monthStart = at("2026-11-01T00:00:00Z");
    const real = await realAnthropicSpend(db, monthStart, now, 0.95);
    expect(real?.coveredUntil?.toISOString()).toBe("2026-11-19T00:00:00.000Z");
    expect(real?.billedEur).toBeCloseTo(0.36, 6); // 0.40 USD × 0.90
    expect(real?.replacedEstimateEur).toBeCloseTo(0.5, 6);

    // 0.5 + 0.2 + 0.1 estimated → 0.36 billed + 0.2 + 0.1
    expect(await monthSpendEur(db, now)).toBeCloseTo(0.66, 6);

    // A transcription request that never returned may be billed: it counts (unfinished or
    // lost), a provider refusal or a confirmed call (already in the ledger) does not.
    const attempt = (status: "started" | "ok" | "rejected" | "lost", eur: number) => ({
      userId,
      provider: "elevenlabs",
      model: "scribe_v3",
      startS: 0,
      durationS: 3600,
      status,
      estimatedCostEur: eur,
      createdAt: at("2026-11-10T10:00:00Z"),
    });
    await db
      .insert(schema.sttAttempts)
      .values([
        attempt("lost", 0.2),
        attempt("started", 0.05),
        attempt("rejected", 9),
        attempt("ok", 9),
      ]);
    expect(await unconfirmedSttSpendEur(db, monthStart)).toBeCloseTo(0.25, 6);
    expect(await monthSpendEur(db, now)).toBeCloseTo(0.91, 6);
    await db.delete(schema.sttAttempts);
  });

  it("re-seals the admin key when the master key rotates", async () => {
    const next = randomBytes(32).toString("base64");
    await rotateMasterKey(db, master, next);
    expect((await openBillingKey(db, "anthropic", next))?.adminKey).toBe(
      "sk-ant-admin01-secret-value-1234",
    );
  });

  it("forgets the billed figures when the key is removed", async () => {
    await deleteBillingKey(db, "anthropic", userId);
    expect(await realAnthropicSpend(db, new Date("2026-11-01T00:00:00Z"), now, 0.9)).toBeNull();
    expect(await db.query.billingDays.findMany()).toEqual([]);
  });
});

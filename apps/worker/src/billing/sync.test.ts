import { randomBytes } from "node:crypto";
import { createDb, saveBillingKey, saveProviderKey, schema } from "@opennotetaker/db";
import { runMigrations } from "@opennotetaker/db/migrate";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { syncBilling } from "./sync";

// Integration test: runs only with TEST_DATABASE_URL (see packages/db/src/ai-config.test.ts).
const url = process.env.TEST_DATABASE_URL;
const master = randomBytes(32).toString("base64");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe.skipIf(!url)("billing sync (Postgres, fake APIs)", () => {
  const { db, close } = url ? createDb(url, { max: 2 }) : ({} as ReturnType<typeof createDb>);
  const log = { info: () => {}, warn: () => {}, error: () => {} } as never;
  const env = { APP_ENCRYPTION_KEY: master, AI_PROVIDERS: "live" } as never;
  const calls: string[] = [];

  const fakeFetch = (async (input: string | URL | Request) => {
    const u = new URL(String(input instanceof Request ? input.url : input));
    calls.push(u.pathname + u.search);
    if (u.hostname === "www.ecb.europa.eu") {
      return new Response("<Cube time='2026-11-27'><Cube currency='USD' rate='1.0800'/></Cube>");
    }
    if (u.pathname.endsWith("/v1/organizations/api_keys")) {
      return json({
        data: [
          {
            id: "apikey_ont",
            name: "OpenNotetaker",
            partial_key_hint: "sk-ant-api03-R2D...fgAA",
            status: "active",
            type: "api_key",
          },
          {
            id: "apikey_cma",
            name: "CMA-living",
            partial_key_hint: "sk-ant-api03-Q1W...q9Lm",
            status: "active",
            type: "api_key",
          },
        ],
        has_more: false,
        first_id: "apikey_ont",
        last_id: "apikey_cma",
      });
    }
    if (u.pathname.endsWith("/v1/organizations/analytics/cost")) {
      const row = (day: string, amount: string) => ({
        starting_at: `${day}T00:00:00Z`,
        ending_at: `${day}T23:59:59Z`,
        group: {},
        cost: { currency: "USD", amount, list_amount: amount, requests: null },
      });
      // Like the real API: only days inside [starting_at, ending_at).
      const from = u.searchParams.get("starting_at") ?? "";
      const to = u.searchParams.get("ending_at") ?? "";
      const inRange = (rows: ReturnType<typeof row>[]) =>
        rows.filter((r) => r.starting_at >= from && r.starting_at < to);
      return u.searchParams.get("page")
        ? json({
            data: inRange([row("2026-11-20", "100")]),
            has_more: false,
            next_page: null,
            data_refreshed_at: "2026-11-27T06:00:00Z",
          })
        : json({
            data: inRange([row("2026-11-19", "250.5")]),
            has_more: true,
            next_page: "p2",
            data_refreshed_at: "2026-11-27T06:00:00Z",
          });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  let userId = "";
  beforeAll(async () => {
    await runMigrations(url as string);
    await db.execute(
      sql`delete from billing_days; delete from billing_sources; delete from fx_rates; delete from provider_credentials`,
    );
    const [u] = await db
      .insert(schema.users)
      .values({ email: `billsync-${Date.now()}@example.com` })
      .returning({ id: schema.users.id });
    userId = u?.id as string;
    await saveProviderKey(db, "anthropic", "sk-ant-api03-whatever-value-fgAA", master, userId);
    await saveBillingKey(db, "anthropic", "sk-ant-admin01-test-key-value-0001", master, userId);
  });
  afterAll(async () => {
    await db.execute(
      sql`delete from billing_days; delete from billing_sources; delete from fx_rates; delete from provider_credentials`,
    );
    await close?.();
  });

  it("stores the ECB rate, matches OpenNotetaker's key and the billed spend of that key only", async () => {
    await syncBilling(
      { db, env, log },
      { fetch: fakeFetch, now: new Date("2026-11-27T12:00:00Z") },
    );

    expect((await db.query.fxRates.findFirst())?.usdToEur).toBeCloseTo(0.925926, 6);
    const source = await db.query.billingSources.findFirst();
    expect(source).toMatchObject({
      apiKeyId: "apikey_ont",
      apiKeyName: "OpenNotetaker",
      lastSyncOk: true,
      lastError: null,
    });
    expect(source?.dataRefreshedAt?.toISOString()).toBe("2026-11-27T06:00:00.000Z");
    const days = await db.query.billingDays.findMany({ orderBy: schema.billingDays.day });
    expect(days.map((d) => [d.day, d.amountUsd])).toEqual([
      ["2026-11-19", 2.505],
      ["2026-11-20", 1],
    ]);
    expect(calls.some((c) => c.includes("api_key_ids") && c.includes("apikey_ont"))).toBe(true);
    expect(calls.some((c) => c.includes("apikey_cma"))).toBe(false);
  });

  it("records a content-free reason when the admin key is rejected", async () => {
    const reject = (async () =>
      json(
        { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } },
        401,
      )) as typeof fetch;
    await syncBilling({ db, env, log }, { fetch: reject, now: new Date("2026-11-27T13:00:00Z") });
    const source = await db.query.billingSources.findFirst();
    expect(source).toMatchObject({ lastSyncOk: false, lastError: "admin_key_rejected" });
  });
});

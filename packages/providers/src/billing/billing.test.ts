import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { centsToUsd, costWindows, fetchDailyCost, findApiKeyByHint } from "./anthropic-billing";
import { parseEcbUsdToEur } from "./ecb";

const page = (data: unknown[], next?: unknown, refreshed = "2026-11-29T10:00:00Z") => ({
  data,
  data_refreshed_at: refreshed,
  hasNextPage: () => next !== undefined,
  getNextPage: async () => next,
});
const row = (day: string, amount: string, list = amount) => ({
  starting_at: `${day}T00:00:00Z`,
  ending_at: `${day}T23:59:59Z`,
  group: {},
  cost: { currency: "USD", amount, list_amount: list, requests: null },
});

describe("Anthropic billed spend", () => {
  it("converts cents strings to dollars", () => {
    expect(centsToUsd("41280.000000")).toBe(412.8);
  });

  it("splits long ranges into ≤31-day windows and never before 2026-01-01", () => {
    const w = costWindows(new Date("2025-12-01T00:00:00Z"), new Date("2026-03-01T00:00:00Z"));
    expect(w[0]?.[0].toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(w.every(([a, b]) => b.getTime() - a.getTime() <= 31 * 86_400_000)).toBe(true);
    expect(w.at(-1)?.[1].toISOString()).toBe("2026-03-01T00:00:00.000Z");
  });

  it("sums cost rows per UTC day across pages and keeps data_refreshed_at", async () => {
    const calls: unknown[] = [];
    const second = page([row("2026-11-02", "50.5")]);
    const client = {
      beta: {
        organization: {
          analytics: {
            cost: {
              list: async (params: unknown) => {
                calls.push(params);
                return page([row("2026-11-01", "120"), row("2026-11-02", "30", "40")], second);
              },
            },
          },
        },
      },
    } as unknown as Anthropic;
    const r = await fetchDailyCost(
      client,
      "apikey_1",
      new Date("2026-11-01T00:00:00Z"),
      new Date("2026-11-29T00:00:00Z"),
    );
    expect(r.days).toEqual([
      { day: "2026-11-01", amountUsd: 1.2, listAmountUsd: 1.2 },
      { day: "2026-11-02", amountUsd: 0.805, listAmountUsd: 0.905 },
    ]);
    expect(r.dataRefreshedAt).toBe("2026-11-29T10:00:00Z");
    expect(calls[0]).toMatchObject({ time_bucket_width: "1d", api_key_ids: ["apikey_1"] });
  });

  it("matches the API key by its last 4 characters, only when unique", async () => {
    const keys = (list: Array<{ id: string; name: string; partial_key_hint: string | null }>) =>
      ({
        beta: {
          organization: {
            apiKeys: {
              list: () =>
                (async function* () {
                  yield* list;
                })(),
            },
          },
        },
      }) as unknown as Anthropic;
    const two = keys([
      { id: "k1", name: "OpenNotetaker", partial_key_hint: "sk-ant-api03-R2D...fgAA" },
      { id: "k2", name: "CMA-living", partial_key_hint: "sk-ant-api03-XyZ...q9Lm" },
    ]);
    expect(await findApiKeyByHint(two, "fgAA")).toEqual({ id: "k1", name: "OpenNotetaker" });
    expect(await findApiKeyByHint(two, "zzzz")).toBeNull();
    const dup = keys([
      { id: "k1", name: "a", partial_key_hint: "x...fgAA" },
      { id: "k2", name: "b", partial_key_hint: "y...fgAA" },
    ]);
    expect(await findApiKeyByHint(dup, "fgAA")).toBeNull();
  });
});

describe("ECB USD→EUR", () => {
  it("inverts the USD-per-EUR quote", () => {
    const xml = `<Cube><Cube time='2026-11-27'><Cube currency='USD' rate='1.0800'/><Cube currency='JPY' rate='160.1'/></Cube></Cube>`;
    expect(parseEcbUsdToEur(xml)).toEqual({ day: "2026-11-27", usdToEur: 0.925926 });
  });

  it("returns null when the feed has no USD rate", () => {
    expect(parseEcbUsdToEur("<Cube time='2026-11-27'></Cube>")).toBeNull();
  });
});

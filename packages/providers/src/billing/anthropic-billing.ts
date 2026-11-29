import Anthropic from "@anthropic-ai/sdk";

/**
 * Real (billed) Claude spend, read with an Admin API key through Anthropic's Usage and Cost
 * Analytics API (`/v1/organizations/analytics/cost`). Amounts are what Anthropic bills: after
 * discounts, before credits, in USD. Data lands within ~4 h (up to 24 h), so the caller keeps
 * estimating from billed tokens for anything after `dataRefreshedAt`.
 */
export interface BilledDay {
  /** UTC day, YYYY-MM-DD. */
  day: string;
  amountUsd: number;
  listAmountUsd: number;
}

export interface AnthropicBilling {
  days: BilledDay[];
  /** Where complete data ends (null when nothing has landed yet for the range). */
  dataRefreshedAt: string | null;
}

export interface MatchedKey {
  id: string;
  name: string;
}

/** The API's earliest allowed date and its maximum span per request. */
const EARLIEST = Date.UTC(2026, 0, 1);
const MAX_SPAN_MS = 31 * 24 * 60 * 60 * 1000;

export function adminClient(adminKey: string, doFetch?: typeof fetch): Anthropic {
  return new Anthropic({
    apiKey: adminKey,
    maxRetries: 2,
    timeout: 30_000,
    ...(doFetch ? { fetch: doFetch } : {}),
  });
}

/** Amounts come as decimal strings in cents ("41280.000000" = $412.80). */
export const centsToUsd = (cents: string): number => Number(cents) / 100;

/** Splits [from, to) into windows the API accepts (≤ 31 days, not before 2026-01-01). */
export function costWindows(from: Date, to: Date): Array<[Date, Date]> {
  const out: Array<[Date, Date]> = [];
  let start = Math.max(from.getTime(), EARLIEST);
  while (start < to.getTime()) {
    const end = Math.min(start + MAX_SPAN_MS, to.getTime());
    out.push([new Date(start), new Date(end)]);
    start = end;
  }
  return out;
}

/**
 * Finds the organization API key OpenNotetaker uses, by its last 4 characters (the same hint we
 * store and show). Only active keys; null when there is no unique match.
 */
export async function findApiKeyByHint(
  client: Anthropic,
  last4: string,
): Promise<MatchedKey | null> {
  const matches: MatchedKey[] = [];
  for await (const key of client.beta.organization.apiKeys.list({ status: "active" })) {
    if (key.partial_key_hint?.endsWith(last4)) matches.push({ id: key.id, name: key.name });
  }
  return matches.length === 1 ? (matches[0] as MatchedKey) : null;
}

/** Billed spend per UTC day for one API key over [from, to). */
export async function fetchDailyCost(
  client: Anthropic,
  apiKeyId: string,
  from: Date,
  to: Date,
): Promise<AnthropicBilling> {
  const byDay = new Map<string, BilledDay>();
  let dataRefreshedAt: string | null = null;
  for (const [start, end] of costWindows(from, to)) {
    let page = await client.beta.organization.analytics.cost.list({
      starting_at: start.toISOString(),
      ending_at: end.toISOString(),
      time_bucket_width: "1d",
      api_key_ids: [apiKeyId],
      limit: 1000,
    });
    for (;;) {
      if (page.data_refreshed_at) dataRefreshedAt = page.data_refreshed_at;
      for (const row of page.data) {
        if (row.cost.currency !== "USD") continue;
        const day = row.starting_at.slice(0, 10);
        const prev = byDay.get(day) ?? { day, amountUsd: 0, listAmountUsd: 0 };
        prev.amountUsd += centsToUsd(row.cost.amount);
        prev.listAmountUsd += centsToUsd(row.cost.list_amount);
        byDay.set(day, prev);
      }
      if (!page.hasNextPage()) break;
      page = await page.getNextPage();
    }
  }
  const days = [...byDay.values()]
    .map((d) => ({ ...d, amountUsd: round6(d.amountUsd), listAmountUsd: round6(d.listAmountUsd) }))
    .sort((a, b) => a.day.localeCompare(b.day));
  return { days, dataRefreshedAt };
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Short, content-free reason for the settings screen and logs. */
export function billingErrorReason(err: unknown): string {
  if (err instanceof Anthropic.APIError && typeof err.status === "number") {
    if (err.status === 401 || err.status === 403) return "admin_key_rejected";
    if (err.status === 404) return "analytics_unavailable";
    if (err.status === 429) return "rate_limited";
    return `http_${err.status}`;
  }
  if (err instanceof Anthropic.APIConnectionError) return "unreachable";
  return "error";
}

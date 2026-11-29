/**
 * USD→EUR from the European Central Bank's daily reference rates (public XML, no key, no
 * personal data). Providers bill in USD; your bank's exact conversion may differ slightly.
 */
export const ECB_DAILY_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";

/** Parses the ECB feed: `<Cube time="2026-11-27">…<Cube currency="USD" rate="1.0812"/>`. */
export function parseEcbUsdToEur(xml: string): { day: string; usdToEur: number } | null {
  const day = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const rate = Number(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/.exec(xml)?.[1]);
  if (!day || !Number.isFinite(rate) || rate <= 0) return null;
  // The feed quotes USD per 1 EUR; we need EUR per 1 USD.
  return { day, usdToEur: Math.round((1 / rate) * 1e6) / 1e6 };
}

export async function fetchEcbUsdToEur(doFetch: typeof fetch = fetch) {
  const res = await doFetch(ECB_DAILY_URL, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`ECB feed returned HTTP ${res.status}`);
  const parsed = parseEcbUsdToEur(await res.text());
  if (!parsed) throw new Error("ECB feed had no USD rate");
  return parsed;
}

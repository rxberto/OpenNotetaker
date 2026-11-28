/** Providers bill in USD; the ledger stores EUR using a configurable rate (USD_TO_EUR). */
export const usdToEur = (usd: number, rate: number) => Math.round(usd * rate * 1e6) / 1e6;

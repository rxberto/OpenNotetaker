/** Normalized usage every provider adapter returns, for the cost ledger. */
export interface Usage {
  units: number;
  unit: "seconds" | "input_tokens" | "output_tokens" | "tokens" | "bytes";
  costEur: number;
}

export const USAGE_KINDS = ["stt", "llm", "storage"] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

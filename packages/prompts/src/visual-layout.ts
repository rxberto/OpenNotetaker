import type { VisualBlock } from "./analysis-v2";

export type Span = "full" | "wide" | "narrow";

/**
 * Rows of the visual brief: "wide" (2/3) and "narrow" (1/3) only sit side by side as a pair;
 * an unpaired one becomes full width, so the grid never leaves a hole. Pure, unit-tested.
 */
export function layoutSpans(blocks: Pick<VisualBlock, "width" | "kind">[]): Span[] {
  const out: Span[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const w = blocks[i]?.width ?? "full";
    const next = blocks[i + 1]?.width;
    // Steps, tables and figures need the whole row to read well.
    const wantsFull = ["steps", "status", "figures"].includes(blocks[i]?.kind ?? "");
    if (!wantsFull && w !== "full" && next && next !== "full" && next !== w) {
      const nextFull = ["steps", "status", "figures"].includes(blocks[i + 1]?.kind ?? "");
      if (!nextFull) {
        out.push(w, next);
        i++;
        continue;
      }
    }
    out.push("full");
  }
  return out;
}

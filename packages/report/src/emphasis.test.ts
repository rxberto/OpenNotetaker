import { describe, expect, it } from "vitest";
import { parseEmphasis, plainText } from "./emphasis";

describe("parseEmphasis", () => {
  it("bolds **marked** text only", () => {
    expect(parseEmphasis("Plazo **15 de enero** sin falta")).toEqual([
      { text: "Plazo ", strong: false },
      { text: "15 de enero", strong: true },
      { text: " sin falta", strong: false },
    ]);
  });

  it("auto-bolds amounts and percentages in plain text", () => {
    const runs = parseEmphasis("Hablamos de 48.000 € y un 15 % de descuento");
    expect(runs.filter((r) => r.strong).map((r) => r.text)).toEqual(["48.000 €", "15 %"]);
  });

  it("never interprets HTML or other markdown", () => {
    const runs = parseEmphasis("<b>x</b> # título _y_");
    expect(runs).toEqual([{ text: "<b>x</b> # título _y_", strong: false }]);
  });

  it("drops unbalanced markers instead of bolding the rest", () => {
    expect(parseEmphasis("a **b c")).toEqual([{ text: "a b c", strong: false }]);
  });

  it("strips markers for plain text", () => {
    expect(plainText("**12 meses** (≈48.000 €)")).toBe("12 meses (≈48.000 €)");
  });

  it("stays fast on pathological input (no catastrophic backtracking)", () => {
    const evil = `${"1".repeat(50_000)}x ${"9,".repeat(20_000)}`;
    const t0 = performance.now();
    parseEmphasis(evil);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

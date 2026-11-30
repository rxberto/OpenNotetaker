import { describe, expect, it } from "vitest";
import { layoutSpans } from "./visual-layout";

const b = (width: "full" | "wide" | "narrow", kind = "cards") =>
  ({ width, kind }) as { width: "full" | "wide" | "narrow"; kind: "cards" };

describe("layoutSpans", () => {
  it("pairs a wide block with a narrow one", () => {
    expect(layoutSpans([b("wide"), b("narrow"), b("full")])).toEqual(["wide", "narrow", "full"]);
    expect(layoutSpans([b("narrow"), b("wide")])).toEqual(["narrow", "wide"]);
  });

  it("an unpaired wide or narrow block takes the full row", () => {
    expect(layoutSpans([b("wide"), b("full"), b("narrow")])).toEqual(["full", "full", "full"]);
    expect(layoutSpans([b("wide"), b("wide")])).toEqual(["full", "full"]);
  });

  it("steps, status tables and figures always take the full row", () => {
    expect(layoutSpans([b("wide"), { width: "narrow", kind: "steps" } as never])).toEqual([
      "full",
      "full",
    ]);
  });
});

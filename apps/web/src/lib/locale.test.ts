import { describe, expect, it } from "vitest";
import { isLocale, negotiateLocale } from "./locale";

describe("UI locale negotiation", () => {
  it("picks the best supported language by quality", () => {
    expect(negotiateLocale("en-GB,en;q=0.9,es;q=0.8")).toBe("en");
    expect(negotiateLocale("fr-FR,fr;q=0.9,es;q=0.5,en;q=0.4")).toBe("es");
    expect(negotiateLocale("es-ES")).toBe("es");
    expect(negotiateLocale("de,fr")).toBeNull();
    expect(negotiateLocale("en;q=0,es")).toBe("es");
    expect(negotiateLocale(null)).toBeNull();
  });
  it("accepts only known locales", () => {
    expect(isLocale("en")).toBe(true);
    expect(isLocale("../../etc")).toBe(false);
  });
});

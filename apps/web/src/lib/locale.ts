import { UI_LOCALES, type UiLocale } from "@opennotetaker/report/format";

export const isLocale = (v: unknown): v is UiLocale => UI_LOCALES.includes(v as UiLocale);

/** Best UI locale from an Accept-Language header ("en-GB,en;q=0.9,es;q=0.8" → "en"). */
export function negotiateLocale(header: string | null | undefined): UiLocale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = Number(params.find((p) => p.trim().startsWith("q="))?.split("=")[1] ?? 1);
      return { lang: tag.toLowerCase().split("-")[0], q: Number.isFinite(q) ? q : 0 };
    })
    .filter((x) => x.q > 0)
    .sort((a, b) => b.q - a.q);
  return ranked.map((x) => x.lang).find(isLocale) ?? null;
}

/**
 * Display helpers. Dates are stored in UTC and shown in the user's time zone and language.
 * `locale` is a BCP 47 tag ("es-ES", "en-US"); see `intlLocale` for the app's UI locales.
 */
export type UiLocale = "es" | "en";
export const UI_LOCALES: readonly UiLocale[] = ["es", "en"];
export const intlLocale = (l: string | null | undefined) => (l === "en" ? "en-US" : "es-ES");

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds < 1) return "—";
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0) return `${m} min`;
  return `${total} s`;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDateTime(date: Date, timeZone: string, locale = "es-ES"): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

export function formatDay(date: Date, timeZone: string, locale = "es-ES"): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone }).format(date);
}

/** ISO date (YYYY-MM-DD) → "vie, 5 dic" without time-zone drift. */
export function formatIsoDate(iso: string, locale = "es-ES"): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

/**
 * Euros: two decimals ("0,00 €", "1,50 €"); a third only for real amounts under 10 cents, where it
 * carries information ("0,034 €"). Pass `decimals` to force one precision for a whole column or
 * axis so values line up.
 */
export function formatEur(value: number, locale = "es-ES", decimals?: number): string {
  const d = decimals ?? (value > 0 && value < 0.1 ? 3 : 2);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  }).format(value);
}

/** One precision for a set of amounts (a chart axis, a table column): 3 decimals if any needs it. */
export function eurDecimals(values: number[]): number {
  return values.some((v) => v > 0 && v < 0.1 && Math.round(v * 100) !== v * 100) ? 3 : 2;
}

/** Days from today (in tz) to an ISO date; negative = overdue. */
export function daysUntil(iso: string, now: Date, timeZone: string): number {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
  return Math.round((Date.parse(iso) - Date.parse(today)) / 86_400_000);
}

/** 1536 → "1,5 KB" */
export function formatBytes(bytes: number, locale = "es-ES"): string {
  const units = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: i === 0 ? 0 : 1 }).format(v)} ${units[i]}`;
}

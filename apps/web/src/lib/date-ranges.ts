/**
 * Date presets and grouping for the recordings list, computed in the user's time zone
 * (CLAUDE.md: dates are UTC in the DB, shown in the user's zone). Pure and unit-tested.
 */
export type DatePreset = "today" | "week" | "month";

/** Y-M-D of an instant in a time zone. */
export function zonedYmd(date: Date, timeZone: string): [number, number, number] {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const [y, m, d] = parts.split("-").map(Number);
  return [y as number, m as number, d as number];
}

/** The instant at 00:00 of that calendar day in the time zone. */
export function zonedMidnight(y: number, m: number, d: number, timeZone: string): Date {
  const guess = Date.UTC(y, m - 1, d);
  // Offset of the zone at that moment (e.g. +1 h in Madrid in winter, +2 h in summer).
  const asZone = new Date(new Date(guess).toLocaleString("en-US", { timeZone }));
  const asUtc = new Date(new Date(guess).toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess - (asZone.getTime() - asUtc.getTime()));
}

const addDays = (y: number, m: number, d: number, n: number) => {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()] as const;
};

/** [from, to) for a preset; weeks start on Monday. */
export function presetRange(
  preset: DatePreset,
  now: Date,
  timeZone: string,
): { from: Date; to: Date } {
  const [y, m, d] = zonedYmd(now, timeZone);
  const tomorrow = zonedMidnight(...addDays(y, m, d, 1), timeZone);
  if (preset === "today") return { from: zonedMidnight(y, m, d, timeZone), to: tomorrow };
  if (preset === "week") {
    const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Monday = 0
    return { from: zonedMidnight(...addDays(y, m, d, -weekday), timeZone), to: tomorrow };
  }
  return { from: zonedMidnight(y, m, 1, timeZone), to: tomorrow };
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Custom range from two YYYY-MM-DD values (both inclusive); either may be missing. */
export function customRange(
  fromYmd: string | undefined,
  toYmd: string | undefined,
  timeZone: string,
): { from?: Date; to?: Date } {
  const parse = (v?: string) => {
    const m = v ? YMD.exec(v) : null;
    return m ? ([Number(m[1]), Number(m[2]), Number(m[3])] as const) : null;
  };
  const f = parse(fromYmd);
  const t = parse(toYmd);
  return {
    ...(f ? { from: zonedMidnight(...f, timeZone) } : {}),
    ...(t ? { to: zonedMidnight(...addDays(...t, 1), timeZone) } : {}),
  };
}

export type GroupKey = "today" | "yesterday" | "week" | `month:${string}`;

/** List section for a recording date: Today, Yesterday, This week, then one per month. */
export function groupKey(date: Date, now: Date, timeZone: string): GroupKey {
  const [y, m, d] = zonedYmd(now, timeZone);
  const t = date.getTime();
  const today = zonedMidnight(y, m, d, timeZone).getTime();
  if (t >= today) return "today";
  if (t >= zonedMidnight(...addDays(y, m, d, -1), timeZone).getTime()) return "yesterday";
  if (t >= presetRange("week", now, timeZone).from.getTime()) return "week";
  const [gy, gm] = zonedYmd(date, timeZone);
  return `month:${gy}-${String(gm).padStart(2, "0")}`;
}

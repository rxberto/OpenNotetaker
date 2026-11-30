import "server-only";
import {
  latestUsdToEur,
  realAnthropicSpend,
  schema,
  unconfirmedSttSpendEur,
} from "@opennotetaker/db";
import { and, desc, eq, gte, inArray, lt, sql, sum } from "drizzle-orm";
import { getDb } from "@/lib/db";

export interface UsageOverview {
  monthLabelDays: number;
  spentThisMonth: number;
  spentLastMonth: number;
  projectedThisMonth: number;
  budget: number | null;
  /** Hours of recordings transcribed this month (each recording once, whatever the retries). */
  audioHoursThisMonth: number;
  /** Everything (transcription + analysis + chat) per hour of audio. */
  costPerAudioHour: number | null;
  /** Transcription only, per hour of audio. */
  sttCostPerAudioHour: number | null;
  /** Transcription requests that may have been billed without a transcript (in spentThisMonth). */
  unconfirmedSttEur: number;
  recordingsThisMonth: number;
  daily: { day: number; stt: number; llm: number }[];
  monthly: { month: string; stt: number; llm: number }[];
  byProvider: { provider: string; cost: number }[];
  topRecordings: { id: string; title: string | null; cost: number; durationS: number | null }[];
  /** Where the figures come from (instance view only; null for a user's own view). */
  source: {
    /** Anthropic: billed figure connected and covering part of this month. */
    anthropicBilledUntil: string | null;
    anthropicConnected: boolean;
    usdToEur: number;
    fxDay: string | null;
  } | null;
}

const startOfMonthUtc = (d: Date, offset = 0) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));

/**
 * Spend analytics from the usage ledger. Admins see the whole instance (the budget is
 * instance-wide); other users only their own usage.
 */
export async function getUsageOverview(
  userId: string,
  scope: "instance" | "user",
  now = new Date(),
): Promise<UsageOverview> {
  const db = getDb();
  const L = schema.usageLedger;
  const mine = scope === "user" ? eq(L.userId, userId) : undefined;
  const thisMonth = startOfMonthUtc(now);
  const lastMonth = startOfMonthUtc(now, -1);
  const sixMonthsAgo = startOfMonthUtc(now, -5);
  const daysInMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const dayOfMonth = now.getUTCDate();

  const sttRecordings = db
    .selectDistinct({ id: L.recordingId })
    .from(L)
    .where(and(eq(L.kind, "stt"), gte(L.createdAt, thisMonth), mine));
  const [
    current,
    previous,
    daily,
    monthly,
    providers,
    top,
    settings,
    recCount,
    audio,
    unconfirmedSttEur,
  ] = await Promise.all([
    db
      .select({
        total: sum(L.costEur),
        stt: sql<string>`coalesce(sum(case when ${L.kind} = 'stt' then ${L.costEur} else 0 end), 0)`,
      })
      .from(L)
      .where(and(gte(L.createdAt, thisMonth), mine)),
    db
      .select({ total: sum(L.costEur) })
      .from(L)
      .where(and(gte(L.createdAt, lastMonth), lt(L.createdAt, thisMonth), mine)),
    db
      .select({
        day: sql<number>`extract(day from ${L.createdAt} at time zone 'UTC')::int`,
        kind: L.kind,
        cost: sum(L.costEur),
      })
      .from(L)
      .where(and(gte(L.createdAt, thisMonth), mine))
      .groupBy(sql`1`, L.kind),
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${L.createdAt} at time zone 'UTC'), 'YYYY-MM')`,
        kind: L.kind,
        cost: sum(L.costEur),
      })
      .from(L)
      .where(and(gte(L.createdAt, sixMonthsAgo), mine))
      .groupBy(sql`1`, L.kind),
    db
      .select({ provider: L.provider, cost: sum(L.costEur) })
      .from(L)
      .where(and(gte(L.createdAt, thisMonth), mine))
      .groupBy(L.provider)
      .orderBy(desc(sum(L.costEur))),
    db
      .select({
        id: schema.recordings.id,
        title: schema.recordings.title,
        durationS: schema.recordings.durationS,
        cost: sum(L.costEur),
      })
      .from(L)
      .innerJoin(schema.recordings, eq(schema.recordings.id, L.recordingId))
      .where(and(gte(L.createdAt, thisMonth), mine))
      .groupBy(schema.recordings.id)
      .orderBy(desc(sum(L.costEur)))
      .limit(5),
    db.query.aiSettings.findFirst({ where: eq(schema.aiSettings.id, 1) }),
    db
      .select({ n: sql<number>`count(distinct ${L.recordingId})::int` })
      .from(L)
      .where(and(gte(L.createdAt, thisMonth), mine)),
    // Audio hours from the recordings themselves: summing ledger units would count chunk
    // overlaps and a second provider (failover, quality redo) twice.
    db
      .select({ s: sql<string>`coalesce(sum(${schema.recordings.durationS}), 0)` })
      .from(schema.recordings)
      .where(inArray(schema.recordings.id, sttRecordings)),
    unconfirmedSttSpendEur(db, thisMonth, undefined, scope === "user" ? userId : undefined),
  ] as const);

  // Admin view: replace our Claude estimate with Anthropic's billed figure where it exists.
  // Same default as the worker's USD_TO_EUR (env.ts); the ECB rate replaces it once synced.
  const envRate = Number(process.env.USD_TO_EUR);
  const fallbackRate = Number.isFinite(envRate) && envRate > 0 ? envRate : 0.9;
  const [realNow, realPrev, usdToEur, fx, billing] =
    scope === "instance"
      ? await Promise.all([
          realAnthropicSpend(db, thisMonth, now, fallbackRate),
          realAnthropicSpend(db, lastMonth, thisMonth, fallbackRate),
          latestUsdToEur(db, fallbackRate),
          db.query.fxRates.findFirst({ orderBy: desc(schema.fxRates.day) }),
          db.query.billingSources.findFirst({
            where: eq(schema.billingSources.provider, "anthropic"),
          }),
        ])
      : [null, null, fallbackRate, null, null];
  const adjust = (ledger: number, real: typeof realNow) =>
    real ? ledger - real.replacedEstimateEur + real.billedEur : ledger;
  const spentThisMonth = adjust(Number(current[0]?.total ?? 0), realNow) + unconfirmedSttEur;
  const sttSpent = Number(current[0]?.stt ?? 0) + unconfirmedSttEur;
  const audioHoursThisMonth = Number(audio[0]?.s ?? 0) / 3600;

  const dayMap = new Map<number, { stt: number; llm: number }>();
  for (let d = 1; d <= daysInMonth; d++) dayMap.set(d, { stt: 0, llm: 0 });
  for (const r of daily) {
    const entry = dayMap.get(r.day);
    if (entry && (r.kind === "stt" || r.kind === "llm")) entry[r.kind] += Number(r.cost ?? 0);
  }

  const months: { month: string; stt: number; llm: number }[] = [];
  for (let i = -5; i <= 0; i++) {
    const m = startOfMonthUtc(now, i);
    months.push({
      month: `${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, "0")}`,
      stt: 0,
      llm: 0,
    });
  }
  for (const r of monthly) {
    const entry = months.find((m) => m.month === r.month);
    if (entry && (r.kind === "stt" || r.kind === "llm")) entry[r.kind] += Number(r.cost ?? 0);
  }

  return {
    monthLabelDays: daysInMonth,
    spentThisMonth,
    spentLastMonth: adjust(Number(previous[0]?.total ?? 0), realPrev),
    projectedThisMonth:
      dayOfMonth > 0 ? (spentThisMonth / dayOfMonth) * daysInMonth : spentThisMonth,
    budget: scope === "instance" ? (settings?.monthlyBudgetEur ?? null) : null,
    audioHoursThisMonth,
    costPerAudioHour: audioHoursThisMonth > 0 ? spentThisMonth / audioHoursThisMonth : null,
    sttCostPerAudioHour: audioHoursThisMonth > 0 ? sttSpent / audioHoursThisMonth : null,
    unconfirmedSttEur,
    recordingsThisMonth: recCount[0]?.n ?? 0,
    daily: [...dayMap.entries()].map(([day, v]) => ({ day, ...v })),
    monthly: months,
    // Zero-cost rows (e.g. the offline sample providers) add nothing to a spend view.
    byProvider: providers
      .map((p) => ({
        provider: p.provider,
        cost:
          p.provider === "anthropic" ? adjust(Number(p.cost ?? 0), realNow) : Number(p.cost ?? 0),
      }))
      .filter((p) => p.cost > 0)
      .sort((a, b) => b.cost - a.cost),
    topRecordings: top
      .map((t) => ({ id: t.id, title: t.title, durationS: t.durationS, cost: Number(t.cost ?? 0) }))
      .filter((t) => t.cost > 0),
    source:
      scope === "instance"
        ? {
            anthropicConnected: !!billing,
            anthropicBilledUntil: realNow?.coveredUntil?.toISOString() ?? null,
            usdToEur,
            fxDay: fx?.day ?? null,
          }
        : null,
  };
}

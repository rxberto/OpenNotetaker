import { ArrowRight, AudioLines, BadgeCheck, Calculator, Coins } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { BudgetMeter } from "@/components/usage/budget-meter";
import { StackedBars } from "@/components/usage/stacked-bars";
import { StatTile } from "@/components/usage/stat-tile";
import { formatDuration, formatEur } from "@/lib/format";
import { isAdmin } from "@/lib/server/admin";
import { getIntlLocale } from "@/lib/server/locale";
import { currentUserId } from "@/lib/server/session";
import { getUsageOverview } from "@/lib/server/usage";

export const dynamic = "force-dynamic";

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export default async function UsagePage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const admin = await isAdmin(userId);
  const t = await getTranslations("usage");
  const lc = await getIntlLocale();
  const u = await getUsageOverview(userId, admin ? "instance" : "user");
  const now = new Date();
  const monthName = MONTHS[now.getUTCMonth()] ?? "";
  const delta =
    u.spentLastMonth > 0 ? (u.spentThisMonth - u.spentLastMonth) / u.spentLastMonth : null;
  const series = [
    { label: t("series.stt"), color: "var(--viz-2)" },
    { label: t("series.llm"), color: "var(--viz-1)" },
  ];
  const maxProvider = Math.max(...u.byProvider.map((p) => p.cost), 0);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 pt-6 pb-16 sm:px-8 sm:pt-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">
            {admin ? t("subtitleInstance") : t("subtitleUser")}
          </p>
        </div>
        {admin && (
          <Link
            href="/settings/providers"
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            {t("changeBudget")} <ArrowRight className="size-4" />
          </Link>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <BudgetMeter
          spent={u.spentThisMonth}
          budget={u.budget}
          projected={u.projectedThisMonth}
          unconfirmed={u.unconfirmedSttEur}
        />
        <div className="grid grid-cols-2 gap-3">
          <StatTile
            label={t("tiles.lastMonth")}
            value={formatEur(u.spentLastMonth, lc)}
            delta={
              delta == null
                ? null
                : {
                    text: t("tiles.vsLastMonth", {
                      pct: `${delta > 0 ? "+" : ""}${Math.round(delta * 100)}`,
                    }),
                    good: delta <= 0,
                  }
            }
          />
          <StatTile
            label={t("tiles.perHour")}
            value={u.costPerAudioHour == null ? "—" : formatEur(u.costPerAudioHour, lc)}
            hint={
              u.sttCostPerAudioHour == null
                ? null
                : t("tiles.perHourStt", { value: formatEur(u.sttCostPerAudioHour, lc) })
            }
          />
          <StatTile label={t("tiles.audio")} value={formatDuration(u.audioHoursThisMonth * 3600)} />
          <StatTile label={t("tiles.recordings")} value={String(u.recordingsThisMonth)} />
        </div>
      </div>

      <section className="ont-card rounded-2xl p-5">
        <StackedBars
          title={t("charts.daily", { month: monthName })}
          tableLabel={t("charts.table")}
          series={series}
          tickEvery={5}
          data={u.daily.map((d) => ({
            key: String(d.day),
            label: String(d.day),
            fullLabel: `${d.day} ${monthName}`,
            values: [d.stt, d.llm],
          }))}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="ont-card rounded-2xl p-5">
          <StackedBars
            compact
            title={t("charts.monthly")}
            tableLabel={t("charts.table")}
            series={series}
            data={u.monthly.map((m) => {
              const [y, mm] = m.month.split("-").map(Number);
              const label = MONTHS[(mm ?? 1) - 1] ?? m.month;
              return { key: m.month, label, fullLabel: `${label} ${y}`, values: [m.stt, m.llm] };
            })}
          />
        </section>

        <section className="space-y-3 ont-card rounded-2xl p-5">
          <h2 className="text-sm font-medium">{t("charts.byProvider")}</h2>
          {u.byProvider.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {u.byProvider.map((p) => (
                <li key={p.provider}>
                  <div className="flex justify-between gap-2">
                    <span>
                      {t.has(`providers.${p.provider}`) ? t(`providers.${p.provider}`) : p.provider}
                    </span>
                    <span className="tabular-nums">{formatEur(p.cost, lc)}</span>
                  </div>
                  <div
                    className="mt-1.5 h-2 rounded-full"
                    style={{ background: "var(--viz-track)" }}
                  >
                    <div
                      className="h-2 rounded-full"
                      style={{
                        width: `${maxProvider ? (p.cost / maxProvider) * 100 : 0}%`,
                        background: "var(--viz-1)",
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <h2 className="pt-3 text-sm font-medium">{t("charts.topRecordings")}</h2>
          {u.topRecordings.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("emptyRecordings")}</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {u.topRecordings.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="py-2">
                      <Link href={`/recordings/${r.id}`} className="hover:underline">
                        {r.title ?? t("untitled")}
                      </Link>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {formatDuration(r.durationS)}
                      </span>
                    </td>
                    <td className="py-2 text-right tabular-nums">{formatEur(r.cost, lc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
      {u.source && (
        <section className="space-y-3 ont-card rounded-2xl p-5">
          <h2 className="text-sm font-medium">{t("source.title")}</h2>
          <ul className="space-y-2.5 text-sm">
            <li className="flex gap-2.5">
              {u.source.anthropicBilledUntil ? (
                <BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Calculator className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              )}
              <span>
                {u.source.anthropicBilledUntil
                  ? t("source.claudeBilled", {
                      date: new Date(u.source.anthropicBilledUntil).toLocaleDateString(lc, {
                        day: "numeric",
                        month: "short",
                        timeZone: "UTC",
                      }),
                    })
                  : u.source.anthropicConnected
                    ? t("source.claudeWaiting")
                    : t("source.claudeEstimate")}{" "}
                {!u.source.anthropicConnected && (
                  <Link href="/settings/providers" className="underline underline-offset-2">
                    {t("source.connect")}
                  </Link>
                )}
              </span>
            </li>
            <li className="flex gap-2.5">
              <AudioLines className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>{t("source.stt")}</span>
            </li>
            <li className="flex gap-2.5">
              <Coins className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span>
                {u.source.fxDay
                  ? t("source.fxEcb", {
                      rate: u.source.usdToEur.toLocaleString(lc, { maximumFractionDigits: 4 }),
                      day: u.source.fxDay,
                    })
                  : t("source.fxFixed", {
                      rate: u.source.usdToEur.toLocaleString(lc, { maximumFractionDigits: 4 }),
                    })}
              </span>
            </li>
          </ul>
        </section>
      )}
      <p className="text-xs text-muted-foreground">{t("note")}</p>
    </div>
  );
}

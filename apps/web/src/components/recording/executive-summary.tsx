import type { ExecutiveSummary } from "@opennotetaker/prompts";
import { AlertTriangle, ArrowRight, Briefcase, CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Emph } from "@/components/emph";

/** One-page brief shown first for long conversations. */
export function ExecutiveSummaryCard({ summary }: { summary: ExecutiveSummary }) {
  const t = useTranslations("recording.executive");
  return (
    <section className="relative overflow-hidden rounded-2xl border bg-card p-5 sm:p-6">
      <div className="pointer-events-none absolute -top-20 -right-20 size-56 rounded-full bg-sky-500/10 blur-3xl" />
      <p className="relative flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        <Briefcase className="size-3.5" /> {t("title")}
      </p>
      <p className="relative mt-3 text-[15px] leading-relaxed">
        <Emph text={summary.situation} />
      </p>
      <div className="relative mt-5 grid gap-5 md:grid-cols-2">
        {summary.outcomes.length > 0 && (
          <div>
            <h3 className="text-sm font-medium">{t("outcomes")}</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {summary.outcomes.map((o) => (
                <li key={o} className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <Emph text={o} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {summary.risks.length > 0 && (
          <div>
            <h3 className="text-sm font-medium">{t("risks")}</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {summary.risks.map((r) => (
                <li key={r} className="flex gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <Emph text={r} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {summary.recommendation && (
        <div className="relative mt-5 flex gap-3 rounded-xl bg-foreground p-4 text-sm text-background">
          <ArrowRight className="mt-0.5 size-4 shrink-0" />
          <p>
            <span className="font-semibold">{t("recommendation")}: </span>
            <Emph text={summary.recommendation} className="[&_strong]:text-background" />
          </p>
        </div>
      )}
    </section>
  );
}

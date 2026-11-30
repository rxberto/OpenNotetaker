import { AlertTriangle, CircleCheck, OctagonAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatEur } from "@/lib/format";
import { useIntlLocale } from "@/lib/use-intl-locale";

/** Hero figure + meter: how much of the monthly cap is used (severity by color AND icon/label). */
export function BudgetMeter({
  spent,
  budget,
  projected,
  unconfirmed = 0,
}: {
  spent: number;
  budget: number | null;
  projected: number;
  /** Part of `spent`: transcription requests that may have been billed without a transcript. */
  unconfirmed?: number;
}) {
  const t = useTranslations("usage.budget");
  const lc = useIntlLocale();
  const share = budget && budget > 0 ? spent / budget : null;
  const level =
    share == null ? "none" : share >= 1 ? "critical" : share >= 0.8 ? "warning" : "good";
  const color =
    level === "critical"
      ? "var(--viz-critical)"
      : level === "warning"
        ? "var(--viz-warning)"
        : "var(--viz-1)";
  const Icon =
    level === "critical" ? OctagonAlert : level === "warning" ? AlertTriangle : CircleCheck;

  return (
    <section className="ont-card rounded-2xl p-5 sm:p-6">
      <p className="text-sm text-muted-foreground">{t("spentThisMonth")}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-5xl font-semibold tracking-tight">{formatEur(spent, lc)}</span>
        {budget != null && (
          <span className="text-muted-foreground">
            {t("of", { budget: formatEur(budget, lc) })}
          </span>
        )}
      </p>
      {share != null && (
        <>
          <meter
            className="sr-only"
            min={0}
            max={budget ?? 0}
            value={spent}
            aria-label={t("meterLabel")}
          />
          <div
            aria-hidden
            className="mt-4 h-2.5 overflow-hidden rounded-full"
            style={{ background: "var(--viz-track)" }}
          >
            <div
              className="h-full rounded-full"
              // Any real spend shows at least a sliver, so "something was spent" is visible.
              style={{
                width: spent > 0 ? `max(6px, ${Math.min(100, share * 100)}%)` : "0%",
                background: color,
              }}
            />
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-sm">
            <Icon className="size-4" style={{ color }} aria-hidden />
            {t(`level.${level}`, {
              pct: spent > 0 && share < 0.01 ? "<1" : String(Math.round(share * 100)),
            })}
          </p>
        </>
      )}
      <p className="mt-3 text-sm text-muted-foreground">
        {share == null ? t("noBudget") : null} {t("projected", { value: formatEur(projected, lc) })}
      </p>
      {unconfirmed > 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
          {t("unconfirmed", { value: formatEur(unconfirmed, lc) })}
        </p>
      )}
    </section>
  );
}

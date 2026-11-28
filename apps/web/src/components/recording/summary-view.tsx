import type { StoredAnalysis as AnalysisV1 } from "@opennotetaker/prompts";
import { useTranslations } from "next-intl";
import { CopySummaryButton } from "./copy-summary";
import { Timestamp } from "./player";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card p-5">
      <h3 className="font-medium">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function SummaryView({ analysis }: { analysis: AnalysisV1 }) {
  const t = useTranslations("recording.summary");
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-4">
        <section className="rounded-2xl border bg-card p-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {t("tldr")}
            </p>
            <CopySummaryButton analysis={analysis} />
          </div>
          <p className="mt-2 text-[15px] leading-relaxed">{analysis.summary.tldr}</p>
        </section>

        {analysis.summary.bullets.length > 0 && (
          <Section title={t("keyPoints")}>
            <ul className="space-y-2 text-sm">
              {analysis.summary.bullets.map((b) => (
                <li key={b} className="flex gap-2">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-foreground/40" />
                  {b}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title={t("decisions")}>
          {analysis.decisions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("none")}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {analysis.decisions.map((d) => (
                <li key={d.text} className="flex items-baseline gap-2">
                  <Timestamp t={d.t} className="-ml-1" />
                  <span>{d.text}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="space-y-4">
        {analysis.infographic.key_figures.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {analysis.infographic.key_figures.slice(0, 4).map((f) => (
              <div key={f.label} className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{f.label}</p>
                <p className="mt-1 text-xl font-semibold tracking-tight">{f.value}</p>
              </div>
            ))}
          </div>
        )}
        {analysis.open_questions.length > 0 && (
          <Section title={t("openQuestions")}>
            <ul className="space-y-2 text-sm">
              {analysis.open_questions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </Section>
        )}
        {analysis.amounts.length > 0 && (
          <Section title={t("amounts")}>
            <ul className="space-y-2 text-sm">
              {analysis.amounts.map((a) => (
                <li
                  key={`${a.value}-${a.context}`}
                  className="flex items-baseline justify-between gap-2"
                >
                  <span className="text-muted-foreground">{a.context}</span>
                  <span className="font-medium whitespace-nowrap">{a.value}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {analysis.people_mentioned.length > 0 && (
          <Section title={t("people")}>
            <ul className="space-y-1.5 text-sm">
              {analysis.people_mentioned.map((p) => (
                <li key={p.name}>
                  <span className="font-medium">{p.name}</span>{" "}
                  <span className="text-muted-foreground">· {p.context}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}

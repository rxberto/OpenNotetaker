import type { SpeakerStats } from "@opennotetaker/audio";
import type { StoredAnalysis as AnalysisV1 } from "@opennotetaker/prompts";
import { ArrowRight, AudioLines, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Emph } from "@/components/emph";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SpeakerInfo } from "./speakers";
import { VisualBrief } from "./visual-brief";

const TOPIC_COLORS = [
  "bg-sky-500",
  "bg-emerald-500",
  "bg-violet-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-cyan-500",
];

/**
 * One-glance visual summary rendered from the validated InfographicSpec + local stats.
 * Never renders model-generated HTML (CLAUDE.md → seguridad).
 */
export function Infographic({
  analysis,
  stats,
  speakers,
  meta,
}: {
  analysis: AnalysisV1;
  stats: SpeakerStats | null;
  speakers: Record<string, SpeakerInfo>;
  meta: { date: string; durationS: number | null; type: string };
}) {
  const t = useTranslations("recording.infographic");
  const spec = analysis.infographic;
  const duration = stats?.durationS || meta.durationS || 1;

  // Merge chunk-suffixed labels that resolve to the same person.
  const talk = new Map<string, { name: string; share: number; color: string }>();
  for (const s of stats?.speakers ?? []) {
    const info = speakers[s.speaker];
    const name = info?.name ?? s.speaker;
    const prev = talk.get(name);
    talk.set(name, {
      name,
      share: (prev?.share ?? 0) + s.share,
      color: info?.color.bar ?? "bg-foreground",
    });
  }

  return (
    <article className="relative overflow-hidden rounded-3xl border bg-card p-6 sm:p-8">
      <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-sky-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-24 size-72 rounded-full bg-violet-500/10 blur-3xl" />

      {analysis.visual ? (
        <div className="relative">
          <VisualBrief
            spec={analysis.visual}
            meta={{ date: meta.date, duration: formatDuration(meta.durationS) }}
          />
        </div>
      ) : (
        <>
          <header className="relative">
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-full border px-2 py-0.5">{meta.type}</span>
              {meta.date} · {formatDuration(meta.durationS)}
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              {spec.headline}
            </h2>
          </header>

          {spec.key_figures.length > 0 && (
            <div className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {spec.key_figures.map((f) => (
                <div key={f.label} className="rounded-2xl border bg-background/50 p-4">
                  <p className="text-2xl font-semibold tracking-tight sm:text-3xl">{f.value}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{f.label}</p>
                </div>
              ))}
            </div>
          )}

          <div className="relative mt-6 grid gap-4 md:grid-cols-2">
            {spec.highlights.length > 0 && (
              <section className="rounded-2xl border bg-background/50 p-5">
                <h3 className="flex items-center gap-2 text-sm font-medium">
                  <Sparkles className="size-4" /> {t("highlights")}
                </h3>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {spec.highlights.map((h, i) => (
                    <li key={h} className="flex gap-3">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground text-[11px] font-semibold text-background">
                        {i + 1}
                      </span>
                      <Emph text={h} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {spec.next_steps.length > 0 && (
              <section className="rounded-2xl border bg-background/50 p-5">
                <h3 className="flex items-center gap-2 text-sm font-medium">
                  <ArrowRight className="size-4" /> {t("nextSteps")}
                </h3>
                <ul className="mt-3 space-y-2.5 text-sm">
                  {spec.next_steps.map((s) => (
                    <li key={s} className="flex gap-3">
                      <span className="mt-0.5 size-4 shrink-0 rounded-full border-2 border-foreground/40" />
                      <Emph text={s} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      )}

      {analysis.topics.length > 0 && (
        <section className="relative mt-6">
          <div className="flex h-3 overflow-hidden rounded-full bg-muted">
            {analysis.topics.map((topic, i) => (
              <div
                key={`${topic.name}-${topic.start}`}
                title={topic.name}
                className={cn("h-full opacity-80", TOPIC_COLORS[i % TOPIC_COLORS.length])}
                style={{ width: `${(Math.max(0, topic.end - topic.start) / duration) * 100}%` }}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {analysis.topics.map((topic, i) => (
              <span key={`${topic.name}-l`} className="flex items-center gap-1.5">
                <span
                  className={cn("size-2 rounded-full", TOPIC_COLORS[i % TOPIC_COLORS.length])}
                />
                {topic.name}
              </span>
            ))}
          </div>
        </section>
      )}

      {talk.size > 0 && (
        <section className="relative mt-6">
          <h3 className="text-sm font-medium">{t("talkTime")}</h3>
          <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-muted">
            {[...talk.values()].map((s) => (
              <div
                key={s.name}
                className={cn("h-full", s.color)}
                style={{ width: `${s.share * 100}%` }}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {[...talk.values()].map((s) => (
              <span key={s.name} className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", s.color)} />
                {s.name} · {Math.round(s.share * 100)} %
              </span>
            ))}
          </div>
        </section>
      )}

      <footer className="relative mt-8 flex items-center gap-2 text-xs text-muted-foreground">
        <AudioLines className="size-3.5" /> {t("generatedWith")}
      </footer>
    </article>
  );
}

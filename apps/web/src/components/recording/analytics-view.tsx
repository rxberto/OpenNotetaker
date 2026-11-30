import type { ConversationDynamics, SpeakerStats } from "@opennotetaker/audio";
import type { StoredAnalysis as AnalysisV1 } from "@opennotetaker/prompts";
import { useTranslations } from "next-intl";
import { formatClock, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ClimateView } from "./climate-view";
import { DynamicsView } from "./dynamics-view";
import { Timestamp } from "./player";
import type { SpeakerInfo } from "./speakers";

export function AnalyticsView({
  analysis,
  stats,
  speakers,
  dynamics,
}: {
  analysis: AnalysisV1;
  stats: SpeakerStats | null;
  speakers: Record<string, SpeakerInfo>;
  dynamics: ConversationDynamics | null;
}) {
  const t = useTranslations("recording.analytics");
  const duration = stats?.durationS ?? 0;
  const max = Math.max(...(stats?.speakers.map((s) => s.share) ?? [1]));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:col-span-2">
        {[
          [t("duration"), formatDuration(duration)],
          [t("speakersCount"), String(stats?.speakers.length ?? 0)],
          [t("totalTurns"), String(stats?.turns ?? 0)],
        ].map(([label, value]) => (
          <div key={label} className="ont-card min-w-0 rounded-2xl p-3 sm:p-4">
            <p className="truncate text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 truncate text-xl font-semibold tracking-tight sm:text-2xl">
              {value}
            </p>
          </div>
        ))}
      </div>

      {analysis.climate && (
        <ClimateView climate={analysis.climate} durationS={duration} speakers={speakers} />
      )}

      {dynamics && dynamics.speakers.length > 0 && (
        <DynamicsView dynamics={dynamics} speakers={speakers} />
      )}

      <section className="ont-card rounded-2xl p-5">
        <h3 className="font-medium">{t("talkTime")}</h3>
        <ul className="mt-4 space-y-4 text-sm">
          {stats?.speakers.map((s) => {
            const info = speakers[s.speaker];
            return (
              <li key={s.speaker}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {info?.name ?? s.speaker}
                    {info?.role && (
                      <span className="ml-1 font-normal text-muted-foreground">· {info.role}</span>
                    )}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {Math.round(s.share * 100)} % · {formatClock(s.talkS)}
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-muted">
                  <div
                    className={cn("h-2 rounded-full", info?.color.bar ?? "bg-foreground")}
                    style={{ width: `${(s.share / (max || 1)) * 100}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("turns", { count: s.turns })}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="space-y-4">
        <section className="ont-card rounded-2xl p-5">
          <h3 className="font-medium">{t("topics")}</h3>
          <ol className="mt-3 space-y-3 text-sm">
            {analysis.topics.map((topic) => (
              <li
                key={`${topic.name}-${topic.start}`}
                className="grid grid-cols-[auto_1fr] gap-x-3"
              >
                <Timestamp t={topic.start} className="mt-0.5" />
                <div>
                  <p className="font-medium">{topic.name}</p>
                  <p className="text-muted-foreground">{topic.summary}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section className="ont-card rounded-2xl p-5">
          <h3 className="font-medium">{t("sentiment")}</h3>
          <p className="mt-2 text-sm">
            <span className="mr-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
              {t(`sentimentValue.${analysis.sentiment.overall}`)}
            </span>
            {analysis.sentiment.notes}
          </p>
        </section>
      </div>
    </div>
  );
}

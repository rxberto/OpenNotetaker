"use client";

import type { ClimateMoment, ClimateTone, ConversationClimate } from "@opennotetaker/prompts";
import { CircleCheck, CircleHelp, Flag, Hand, Info, Sparkles, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Timestamp, usePlayer } from "./player";
import type { SpeakerInfo } from "./speakers";

const TONE_COLOR: Record<ClimateTone, string> = {
  agreement: "bg-emerald-500",
  progress: "bg-sky-500",
  neutral: "bg-zinc-300 dark:bg-zinc-600",
  doubt: "bg-amber-400",
  friction: "bg-rose-500",
};

const MOMENT_ICON: Record<ClimateMoment, typeof Flag> = {
  agreement: CircleCheck,
  objection: Hand,
  concern: TriangleAlert,
  interest: Sparkles,
  decision: Flag,
  open_question: CircleHelp,
};

const MOMENT_COLOR: Record<ClimateMoment, string> = {
  agreement: "text-emerald-600 dark:text-emerald-400",
  objection: "text-rose-600 dark:text-rose-400",
  concern: "text-amber-600 dark:text-amber-400",
  interest: "text-sky-600 dark:text-sky-400",
  decision: "text-violet-600 dark:text-violet-400",
  open_question: "text-amber-600 dark:text-amber-400",
};

/**
 * How the conversation went, from what was said: a timeline of phases by tone, the key moments
 * with who said what (and a literal quote), and what is still open. Never people's emotions.
 */
export function ClimateView({
  climate,
  durationS,
  speakers,
}: {
  climate: ConversationClimate;
  durationS: number;
  speakers: Record<string, SpeakerInfo>;
}) {
  const t = useTranslations("recording.climate");
  const { seek } = usePlayer();
  const total = Math.max(durationS, ...climate.phases.map((p) => p.end), 1);
  const tones = [...new Set(climate.phases.map((p) => p.tone))];

  return (
    <section className="ont-card space-y-5 rounded-2xl p-5 lg:col-span-2">
      <div>
        <h3 className="font-medium">{t("title")}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>

      {climate.phases.length > 0 && (
        <div className="space-y-2">
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
            {climate.phases.map((p) => (
              <button
                type="button"
                key={`${p.start}-${p.tone}`}
                onClick={() => seek(p.start)}
                title={`${formatClock(p.start)} · ${t(`tones.${p.tone}`)} · ${p.topic}`}
                aria-label={`${formatClock(p.start)} ${t(`tones.${p.tone}`)}: ${p.topic}`}
                className={cn("h-full transition-opacity hover:opacity-80", TONE_COLOR[p.tone])}
                style={{ width: `${(Math.max(0, p.end - p.start) / total) * 100}%` }}
              />
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {tones.map((tone) => (
              <li key={tone} className="flex items-center gap-1.5">
                <span className={cn("size-2 rounded-full", TONE_COLOR[tone])} aria-hidden />
                {t(`tones.${tone}`)}
              </li>
            ))}
          </ul>
          <ol className="grid gap-1.5 text-sm sm:grid-cols-2">
            {climate.phases.map((p) => (
              <li key={`${p.start}-${p.topic}`} className="flex items-center gap-2">
                <span
                  className={cn("size-2 shrink-0 rounded-full", TONE_COLOR[p.tone])}
                  aria-hidden
                />
                <Timestamp t={p.start} />
                <span className="truncate">{p.topic}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {climate.moments.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium">{t("moments")}</h4>
          <ul className="space-y-3">
            {climate.moments.map((m) => {
              const Icon = MOMENT_ICON[m.kind];
              // By label, or by name once the analysis' labels were named for reading.
              const who = m.speaker
                ? (speakers[m.speaker] ?? Object.values(speakers).find((s) => s.name === m.speaker))
                : undefined;
              return (
                <li key={`${m.kind}-${m.t}-${m.said.slice(0, 20)}`} className="flex gap-3 text-sm">
                  <Icon
                    className={cn("mt-0.5 size-4 shrink-0", MOMENT_COLOR[m.kind])}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{t(`kinds.${m.kind}`)}</span>
                      {who && <span className={who.color.text}>{who.name}</span>}
                      <Timestamp t={m.t} />
                    </p>
                    <p>{m.said}</p>
                    {m.quote && <p className="text-muted-foreground italic">«{m.quote}»</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {climate.unresolved.length > 0 && (
        <div className="space-y-2 rounded-xl bg-amber-500/5 p-4">
          <h4 className="flex items-center gap-2 text-sm font-medium">
            <TriangleAlert className="size-4 text-amber-600 dark:text-amber-400" aria-hidden />
            {t("unresolved")}
          </h4>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {climate.unresolved.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {t("disclaimer")}
      </p>
    </section>
  );
}

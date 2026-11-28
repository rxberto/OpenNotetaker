import type { ConversationDynamics } from "@opennotetaker/audio";
import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { SpeakerInfo } from "./speakers";

export function paceKey(wpm: number): "slow" | "normal" | "fast" {
  if (wpm > 0 && wpm < 110) return "slow";
  if (wpm > 170) return "fast";
  return "normal";
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-medium">
        {value}
        {hint && <span className="ml-1 font-normal text-muted-foreground">{hint}</span>}
      </p>
    </div>
  );
}

/**
 * How the conversation flowed, per person: objective metrics only (pace, interruptions,
 * response time, monologues, questions, fillers). No emotion inference by design.
 */
export function DynamicsView({
  dynamics,
  speakers,
}: {
  dynamics: ConversationDynamics;
  speakers: Record<string, SpeakerInfo>;
}) {
  const t = useTranslations("recording.dynamics");
  return (
    <section className="rounded-2xl border bg-card p-5 lg:col-span-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-medium">{t("title")}</h3>
        <p className="text-xs text-muted-foreground">
          {t("summary", { overlaps: dynamics.overlaps, silences: dynamics.longSilences })}
        </p>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {dynamics.speakers.map((s) => {
          const info = speakers[s.speaker];
          const pace = paceKey(s.wpm);
          return (
            <div key={s.speaker} className="space-y-3 rounded-xl border bg-background/40 p-4">
              <p className={cn("flex items-center gap-2 text-sm font-medium", info?.color.text)}>
                <span className={cn("size-2 rounded-full", info?.color.dot)} />
                {info?.name ?? s.speaker}
              </p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-3">
                <Metric
                  label={t("pace")}
                  value={t("wpm", { wpm: s.wpm })}
                  hint={t(`paceLabel.${pace}`)}
                />
                <Metric
                  label={t("response")}
                  value={s.medianResponseS == null ? "—" : t("seconds", { s: s.medianResponseS })}
                />
                <Metric
                  label={t("interruptions")}
                  value={t("interruptionsValue", {
                    made: s.interruptionsMade,
                    received: s.interruptionsReceived,
                  })}
                />
                <Metric label={t("monologue")} value={t("seconds", { s: s.longestMonologueS })} />
                <Metric label={t("questions")} value={String(s.questions)} />
                <Metric
                  label={t("fillers")}
                  value={String(s.fillers)}
                  hint={
                    s.topFillers.length
                      ? s.topFillers.map((f) => `«${f.word}»`).join(" ")
                      : undefined
                  }
                />
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-4 flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-px size-3.5 shrink-0" /> {t("disclaimer")}
      </p>
    </section>
  );
}

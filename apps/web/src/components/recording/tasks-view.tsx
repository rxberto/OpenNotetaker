"use client";

import type { StoredAnalysis as AnalysisV1 } from "@opennotetaker/prompts";
import { CalendarClock, Handshake } from "lucide-react";
import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { setActionItemDone } from "@/app/(app)/actions";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { daysUntil, formatIsoDate } from "@/lib/format";
import { useIntlLocale } from "@/lib/use-intl-locale";
import { cn } from "@/lib/utils";
import { Timestamp } from "./player";

type Item = {
  id: string;
  text: string;
  owner: string | null;
  dueDate: string | null;
  status: "open" | "done";
};

export function DueBadge({
  iso,
  fallback,
  timeZone,
}: {
  iso: string | null;
  fallback: string | null;
  timeZone: string;
}) {
  const t = useTranslations("recording.tasks");
  const lc = useIntlLocale();
  if (!iso) {
    return (
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
        {fallback ?? t("noDate")}
      </span>
    );
  }
  const days = daysUntil(iso, new Date(), timeZone);
  const label =
    days < 0
      ? t("overdue")
      : days === 0
        ? t("today")
        : days === 1
          ? t("tomorrow")
          : formatIsoDate(iso, lc);
  return (
    <span
      title={days > 1 ? t("inDays", { days }) : formatIsoDate(iso, lc)}
      className={cn(
        "rounded-full px-2 py-0.5 text-xs whitespace-nowrap",
        days < 0 && "bg-red-500/15 text-red-700 dark:text-red-300",
        days >= 0 && days <= 3 && "bg-amber-500/15 text-amber-700 dark:text-amber-300",
        days > 3 && "bg-muted text-muted-foreground",
      )}
    >
      {label}
    </span>
  );
}

export function TasksView({
  items,
  analysis,
  timeZone,
  recording,
  readOnly = false,
}: {
  /** Shared view: nothing can be ticked or added to a calendar. */
  readOnly?: boolean;
  items: Item[];
  analysis: AnalysisV1;
  timeZone: string;
  recording: { id: string; title: string };
}) {
  const t = useTranslations("recording.tasks");
  const [, startTransition] = useTransition();
  const [optimistic, setOptimistic] = useOptimistic(
    items,
    (state, update: { id: string; done: boolean }) =>
      state.map((i) =>
        i.id === update.id
          ? { ...i, status: update.done ? ("done" as const) : ("open" as const) }
          : i,
      ),
  );
  // Timestamps come from the analysis (same order the items were created in).
  const tFor = (text: string) => analysis.action_items.find((a) => a.text === text);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <section className="ont-card rounded-2xl p-5">
        <h3 className="font-medium">{t("actionItems")}</h3>
        {optimistic.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {optimistic.map((item) => {
              const source = tFor(item.text);
              const done = item.status === "done";
              return (
                <li
                  key={item.id}
                  className="flex items-start gap-3 rounded-xl border bg-background/40 px-3 py-2.5"
                >
                  <Checkbox
                    checked={done}
                    disabled={readOnly}
                    className="mt-0.5"
                    onCheckedChange={(checked) =>
                      startTransition(async () => {
                        setOptimistic({ id: item.id, done: checked === true });
                        await setActionItemDone(item.id, checked === true);
                      })
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm", done && "text-muted-foreground line-through")}>
                      {item.text}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                        {item.owner ?? t("unassigned")}
                      </span>
                      <DueBadge
                        iso={item.dueDate}
                        fallback={source?.due_text ?? null}
                        timeZone={timeZone}
                      />
                      <Timestamp t={source?.t} />
                    </div>
                  </div>
                  {item.dueDate && !done && !readOnly && (
                    <AddToCalendar
                      item={{
                        uid: `task-${item.id}`,
                        title: `✅ ${item.text}`,
                        date: item.dueDate,
                        description: recording.title,
                        path: `/recordings/${recording.id}`,
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="space-y-4">
        {analysis.deadlines.length > 0 && (
          <section className="ont-card rounded-2xl p-5">
            <h3 className="flex items-center gap-2 font-medium">
              <CalendarClock className="size-4" /> {t("deadlines")}
            </h3>
            <ul className="mt-3 space-y-3 text-sm">
              {analysis.deadlines.map((d, i) => (
                <li key={`${d.text}-${d.date_text}`} className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span>{d.text}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      <DueBadge iso={d.date} fallback={d.date_text} timeZone={timeZone} />
                      {d.date && !readOnly && (
                        <AddToCalendar
                          item={{
                            uid: `deadline-${recording.id}-${i}`,
                            title: `⏰ ${d.text}`,
                            date: d.date,
                            description: `${recording.title} · ${d.date_text}`,
                            path: `/recordings/${recording.id}${d.t != null ? `?t=${Math.floor(d.t)}` : ""}`,
                          }}
                        />
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{t(`importance.${d.importance}`)}</span>
                    <Timestamp t={d.t} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {analysis.commitments.length > 0 && (
          <section className="ont-card rounded-2xl p-5">
            <h3 className="flex items-center gap-2 font-medium">
              <Handshake className="size-4" /> {t("commitments")}
            </h3>
            <ul className="mt-3 space-y-3 text-sm">
              {analysis.commitments.map((c) => (
                <li key={`${c.who}-${c.text}`}>
                  <p>{c.text}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    {c.who}
                    {c.to_whom ? ` → ${c.to_whom}` : ""}
                    <Timestamp t={c.t} />
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

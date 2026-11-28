"use client";

import { ChevronRight, FileAudio, Handshake } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";
import { setActionItemDone } from "@/app/(app)/actions";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { DueBadge } from "@/components/recording/tasks-view";
import { Checkbox } from "@/components/ui/checkbox";
import { TASK_GROUPS, type TaskGroup, taskGroup } from "@/lib/task-groups";
import { cn } from "@/lib/utils";

export type BoardTask = {
  id: string;
  text: string;
  owner: string | null;
  dueDate: string | null;
  status: "open" | "done";
  recordingId: string;
  recordingTitle: string | null;
};

const ACCENT: Partial<Record<TaskGroup, string>> = {
  overdue: "text-red-600 dark:text-red-400",
  today: "text-amber-600 dark:text-amber-400",
};

/** All tasks across recordings, grouped by urgency; tick to complete (optimistic). */
export function TaskBoard({
  tasks,
  timeZone,
  now,
}: {
  tasks: BoardTask[];
  timeZone: string;
  now: string;
}) {
  const t = useTranslations("tasks");
  const [, startTransition] = useTransition();
  const [owner, setOwner] = useState<string | null>(null);
  const [optimistic, setOptimistic] = useOptimistic(
    tasks,
    (state, u: { id: string; done: boolean }) =>
      state.map((x) =>
        x.id === u.id ? { ...x, status: u.done ? ("done" as const) : ("open" as const) } : x,
      ),
  );
  const owners = [
    ...new Set(tasks.filter((x) => x.status === "open" && x.owner).map((x) => x.owner as string)),
  ].sort();
  const visible = optimistic.filter((x) => !owner || x.owner === owner);
  const today = new Date(now);
  const groups = TASK_GROUPS.map((g) => ({
    key: g,
    items: visible.filter((x) => taskGroup(x, today, timeZone) === g),
  })).filter((g) => g.items.length > 0);

  if (tasks.length === 0) {
    return (
      <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">{t("empty")}</p>
    );
  }

  return (
    <div className="space-y-6">
      {owners.length > 1 && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">{t("filterOwner")}</legend>
          {[null, ...owners].map((o) => (
            <button
              key={o ?? "all"}
              type="button"
              aria-pressed={owner === o}
              onClick={() => setOwner(o)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm",
                owner === o ? "bg-foreground text-background" : "hover:bg-muted",
              )}
            >
              {o ?? t("everyone")}
            </button>
          ))}
        </fieldset>
      )}
      {groups.map((g) => {
        const list = (
          <ul key={`${g.key}-list`} className="divide-y rounded-2xl border bg-card">
            {g.items.map((item) => {
              const done = item.status === "done";
              return (
                <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                  <Checkbox
                    checked={done}
                    aria-label={item.text}
                    className="mt-0.5"
                    onCheckedChange={(v) =>
                      startTransition(async () => {
                        setOptimistic({ id: item.id, done: v === true });
                        await setActionItemDone(item.id, v === true);
                      })
                    }
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className={cn("text-[15px]", done && "text-muted-foreground line-through")}>
                      {item.text}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {item.owner && (
                        <span className="flex items-center gap-1">
                          <Handshake className="size-3" /> {item.owner}
                        </span>
                      )}
                      <Link
                        href={`/recordings/${item.recordingId}`}
                        className="flex min-w-0 items-center gap-1 hover:text-foreground"
                      >
                        <FileAudio className="size-3 shrink-0" />
                        <span className="truncate">{item.recordingTitle ?? t("untitled")}</span>
                      </Link>
                    </div>
                  </div>
                  {!done && (
                    <span className="flex shrink-0 items-center gap-1">
                      <DueBadge iso={item.dueDate} fallback={null} timeZone={timeZone} />
                      {item.dueDate && (
                        <AddToCalendar
                          item={{
                            uid: `task-${item.id}`,
                            title: `✅ ${item.text}`,
                            date: item.dueDate,
                            description: item.recordingTitle ?? undefined,
                            path: `/recordings/${item.recordingId}`,
                          }}
                        />
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        );
        const heading = (
          <>
            <span className={ACCENT[g.key]}>{t(`groups.${g.key}`)}</span>
            <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">
              {g.items.length}
            </span>
          </>
        );
        return g.key === "done" ? (
          <details key={g.key} className="group space-y-3">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium">
              <ChevronRight className="size-4 transition-transform group-open:rotate-90" />
              {heading}
            </summary>
            {list}
          </details>
        ) : (
          <section key={g.key} className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-medium">{heading}</h2>
            {list}
          </section>
        );
      })}
    </div>
  );
}

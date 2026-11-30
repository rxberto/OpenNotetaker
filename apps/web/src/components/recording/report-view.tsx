"use client";

import type { ConversationReport } from "@opennotetaker/prompts";
import { FileText, ListChecks, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useOptimistic, useState, useTransition } from "react";
import { reanalyzeRecording, setActionItemDone } from "@/app/(app)/actions";
import { Emph } from "@/components/emph";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { Timestamp } from "./player";
import type { SpeakerInfo } from "./speakers";

type Item = { id: string; text: string; owner: string | null; status: "open" | "done" };

const TASKS_ID = "report-tasks";

/** "Tema — matiz": the theme reads strong, the nuance muted. */
function SectionTitle({ title }: { title: string }) {
  const [head, ...rest] = title.split(" — ");
  return (
    <h2 className="text-lg font-semibold tracking-tight text-balance">
      {head}
      {rest.length > 0 && (
        <span className="font-normal text-muted-foreground"> — {rest.join(" — ")}</span>
      )}
    </h2>
  );
}

/** Which section is being read: the last one whose top has passed the sticky player. */
function useActiveSection(ids: string[]) {
  const [active, setActive] = useState(ids[0] ?? null);
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        let current = ids[0] ?? null;
        for (const id of ids) {
          const el = document.getElementById(id);
          if (el && el.getBoundingClientRect().top <= 140) current = id;
        }
        // At the very bottom, the last section is the one being read.
        if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4)
          current = ids.at(-1) ?? current;
        setActive(current);
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, [ids]);
  return active;
}

function goTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * The long read: the conversation by theme, each point with its minute. A table of contents
 * follows the reading on wide screens; the open tasks close the report, grouped by person.
 */
export function ReportView({
  recordingId,
  report,
  outdated,
  items,
  speakers,
  readOnly = false,
}: {
  recordingId: string;
  /** Shared view: tasks can't be ticked and there's no "update analysis". */
  readOnly?: boolean;
  report: ConversationReport | undefined;
  outdated: boolean;
  items: Item[];
  speakers: Record<string, SpeakerInfo>;
}) {
  const t = useTranslations("recording.report");
  const [pending, start] = useTransition();
  const [, startTask] = useTransition();
  const [tasks, setTask] = useOptimistic(items, (state, u: { id: string; done: boolean }) =>
    state.map((i) => (i.id === u.id ? { ...i, status: u.done ? "done" : "open" } : i)),
  );
  const sections = report?.sections ?? [];
  const overview = report?.overview ?? null;

  const groups = useMemo(() => {
    const map = new Map<string, Item[]>();
    for (const item of tasks) {
      const who = item.owner ? (speakers[item.owner]?.name ?? item.owner) : t("unassigned");
      map.set(who, [...(map.get(who) ?? []), item]);
    }
    return [...map.entries()];
  }, [tasks, speakers, t]);

  const toc = useMemo(
    () => [
      ...sections.map((s, i) => ({ id: `report-${i}`, label: s.title })),
      ...(tasks.length > 0 ? [{ id: TASKS_ID, label: t("tasks") }] : []),
    ],
    [sections, tasks.length, t],
  );
  const ids = useMemo(() => toc.map((e) => e.id), [toc]);
  const active = useActiveSection(ids);

  if (sections.length === 0) {
    return (
      <div className="ont-card flex flex-col items-center gap-2 rounded-2xl p-8 text-center">
        <FileText className="size-6 text-muted-foreground" />
        <p className="font-medium">
          {outdated && !readOnly ? t("outdatedTitle") : t("emptyTitle")}
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          {outdated && !readOnly ? t("outdatedDescription") : t("emptyDescription")}
        </p>
        {outdated && !readOnly && (
          <Button
            className="mt-2"
            disabled={pending}
            onClick={() => start(() => reanalyzeRecording(recordingId))}
          >
            <Sparkles /> {pending ? t("queued") : t("reanalyze")}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_230px]">
      <article className="ont-card min-w-0 space-y-9 rounded-2xl p-5 sm:p-8">
        {/* Phones and tablets: the contents fold away at the top. */}
        <details className="group rounded-xl border bg-background/40 px-4 py-3 lg:hidden">
          <summary className="cursor-pointer list-none text-sm font-medium">
            {t("contents")}
            <span className="ml-1 text-muted-foreground">({toc.length})</span>
          </summary>
          <ol className="mt-2 space-y-1.5 text-sm text-muted-foreground">
            {toc.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => goTo(e.id)}
                  className="text-left hover:text-foreground"
                >
                  {e.label}
                </button>
              </li>
            ))}
          </ol>
        </details>

        {overview && (
          <p className="text-base leading-relaxed text-pretty sm:text-lg">
            <Emph text={overview} />
          </p>
        )}

        {sections.map((s, i) => (
          <section key={s.title} id={`report-${i}`} className="scroll-mt-24 space-y-3">
            <SectionTitle title={s.title} />
            {s.intro && (
              <p className="text-[15px] leading-relaxed text-foreground/85">
                <Emph text={s.intro} />
              </p>
            )}
            {s.points.length > 0 && (
              <ul className="space-y-2.5">
                {s.points.map((p) => (
                  <li
                    key={`${p.label}-${p.text}`}
                    className="flex gap-3 text-[15px] leading-relaxed"
                  >
                    <span className="mt-[0.6rem] size-1.5 shrink-0 rounded-full bg-foreground/40" />
                    <p className="min-w-0 text-foreground/85">
                      {p.label && (
                        <strong className="font-semibold text-foreground">{p.label}: </strong>
                      )}
                      <Emph text={p.text} />
                      <Timestamp t={p.t} className="ml-1 align-baseline" />
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}

        {groups.length > 0 && (
          <section id={TASKS_ID} className="scroll-mt-24 space-y-4 border-t pt-8">
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <ListChecks className="size-5" /> {t("tasks")}
            </h2>
            {groups.map(([who, list]) => (
              <div key={who} className="space-y-2">
                <p className="text-sm font-medium text-muted-foreground">@{who}</p>
                <ul className="space-y-1.5">
                  {list.map((item) => {
                    const done = item.status === "done";
                    return (
                      <li key={item.id} className="flex items-start gap-3 text-[15px]">
                        <Checkbox
                          checked={done}
                          disabled={readOnly}
                          className="mt-1"
                          aria-label={item.text}
                          onCheckedChange={(checked) =>
                            startTask(async () => {
                              setTask({ id: item.id, done: checked === true });
                              await setActionItemDone(item.id, checked === true);
                            })
                          }
                        />
                        <span className={cn(done && "text-muted-foreground line-through")}>
                          {item.text}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        )}
      </article>

      <nav aria-label={t("contents")} className="hidden lg:block">
        <ol className="sticky top-24 space-y-0.5 border-l">
          {toc.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => goTo(e.id)}
                aria-current={active === e.id ? "location" : undefined}
                className={cn(
                  "-ml-px block w-full border-l-2 border-transparent py-1.5 pr-2 pl-3 text-left text-[13px] leading-snug text-muted-foreground transition-colors hover:text-foreground",
                  active === e.id && "border-foreground font-medium text-foreground",
                )}
              >
                {e.label}
              </button>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}

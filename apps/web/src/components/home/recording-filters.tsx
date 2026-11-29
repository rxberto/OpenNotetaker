"use client";

import { CalendarRange, ListChecks, Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { cn } from "@/lib/utils";

const DATES = ["all", "today", "week", "month", "custom"] as const;
const TYPES = ["meeting", "call", "class", "interview", "note"] as const;

function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "ont-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors",
        on
          ? "border-foreground bg-foreground text-background"
          : "bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Search + date + type filters for the recordings list. Everything lives in the URL (back
 * button and shared links keep the filters); on phones the chips scroll sideways.
 */
export function RecordingFilters() {
  const t = useTranslations("home.filters");
  const tt = useTranslations("meetingType");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, start] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    next.delete("n"); // a new filter starts from the first page
    const qs = next.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  // Debounced search as you type (re-runs only when the text changes).
  // biome-ignore lint/correctness/useExhaustiveDependencies: only react to typing
  useEffect(() => {
    if ((params.get("q") ?? "") === q.trim()) return;
    const id = setTimeout(() => set({ q: q.trim() || null }), 350);
    return () => clearTimeout(id);
  }, [q]);

  const date = (params.get("date") ?? "all") as (typeof DATES)[number];
  const type = params.get("type");
  const tasks = params.get("tasks") === "1";
  const active = !!(params.get("q") || date !== "all" || type || tasks);

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 focus-within:ring-3 focus-within:ring-ring/40">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("search")}
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          aria-label={t("search")}
        />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label={t("clearSearch")}>
            <X className="size-4 text-muted-foreground" />
          </button>
        )}
      </label>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {DATES.map((d) => (
          <Chip
            key={d}
            on={date === d}
            onClick={() =>
              set(
                d === "custom"
                  ? { date: "custom" }
                  : { date: d === "all" ? null : d, from: null, to: null },
              )
            }
          >
            {d === "custom" && <CalendarRange className="size-3.5" aria-hidden />}
            {t(`dates.${d}`)}
          </Chip>
        ))}
        <span className="mx-1 w-px shrink-0 self-stretch bg-border" aria-hidden />
        {TYPES.map((k) => (
          <Chip key={k} on={type === k} onClick={() => set({ type: type === k ? null : k })}>
            {tt(k)}
          </Chip>
        ))}
        <Chip on={tasks} onClick={() => set({ tasks: tasks ? null : "1" })}>
          <ListChecks className="size-3.5" aria-hidden />
          {t("withTasks")}
        </Chip>
      </div>

      {date === "custom" && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">{t("from")}</span>
            <input
              type="date"
              defaultValue={params.get("from") ?? ""}
              onChange={(e) => set({ from: e.target.value || null })}
              className="h-8 rounded-lg border bg-card px-2"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">{t("to")}</span>
            <input
              type="date"
              defaultValue={params.get("to") ?? ""}
              onChange={(e) => set({ to: e.target.value || null })}
              className="h-8 rounded-lg border bg-card px-2"
            />
          </label>
        </div>
      )}

      {active && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            start(() => router.replace(pathname, { scroll: false }));
          }}
          className="text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          {t("clear")}
        </button>
      )}
    </div>
  );
}

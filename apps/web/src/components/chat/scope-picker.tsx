"use client";

import { Check, ChevronDown, FileAudio, Layers, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type ScopeRecording = { id: string; title: string; date: string };

/**
 * "Ask about": all recordings, or the ones the user ticks (one meeting, a call, several…).
 * A light popover with search; empty selection = everything.
 */
export function ScopePicker({
  recordings,
  value,
  onChange,
  up = false,
}: {
  recordings: ScopeRecording[];
  value: string[];
  onChange: (ids: string[]) => void;
  /** Open upwards (composer docked at the bottom). */
  up?: boolean;
}) {
  const t = useTranslations("chat.scope");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const filtered = q ? recordings.filter((r) => r.title.toLowerCase().includes(q)) : recordings;
  const label =
    value.length === 0
      ? t("all")
      : value.length === 1
        ? (recordings.find((r) => r.id === value[0])?.title ?? t("one"))
        : t("many", { count: value.length });
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  return (
    <div ref={root} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-9 max-w-64 items-center gap-2 rounded-full border px-3 text-sm transition-colors hover:bg-muted",
          value.length > 0 && "border-foreground/30 bg-foreground/[0.06]",
        )}
      >
        {value.length === 0 ? (
          <Layers className="size-4 shrink-0" />
        ) : (
          <FileAudio className="size-4 shrink-0" />
        )}
        <span className="truncate">{label}</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <div
          className={cn(
            "absolute left-0 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border bg-popover shadow-xl",
            up ? "bottom-full mb-2" : "top-full mt-2",
          )}
        >
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 text-muted-foreground" />
            <input
              // biome-ignore lint/a11y/noAutofocus: the popover was opened to search
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("search")}
              className="h-10 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div role="listbox" aria-multiselectable className="max-h-72 overflow-y-auto p-1.5">
            <button
              type="button"
              role="option"
              aria-selected={value.length === 0}
              onClick={() => {
                onChange([]);
                setOpen(false);
              }}
              className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-muted"
            >
              <span className="flex size-8 items-center justify-center rounded-lg bg-muted">
                <Layers className="size-4" />
              </span>
              <span className="flex-1">
                <span className="block font-medium">{t("all")}</span>
                <span className="block text-xs text-muted-foreground">{t("allHint")}</span>
              </span>
              {value.length === 0 && <Check className="size-4" />}
            </button>
            {filtered.length > 0 && (
              <p className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                {t("pick")}
              </p>
            )}
            {filtered.map((r) => {
              const on = value.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => toggle(r.id)}
                  className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-muted"
                >
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded border",
                      on && "border-foreground bg-foreground text-background",
                    )}
                  >
                    {on && <Check className="size-3" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{r.title}</span>
                    <span className="block text-xs text-muted-foreground">{r.date}</span>
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && q && (
              <p className="px-2.5 py-3 text-sm text-muted-foreground">{t("noResults")}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

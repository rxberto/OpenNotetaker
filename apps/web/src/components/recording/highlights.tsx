"use client";

import { Highlighter, Loader2, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { deleteHighlight, highlightMoment } from "@/app/(app)/actions";
import { Emph } from "@/components/emph";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import { usePlayer } from "./player";

export interface HighlightItem {
  id: string;
  start: number;
  end: number;
  title: string;
  summary: string;
}

/**
 * "Highlight" in the player: marks the moment being heard; the AI finds where that idea began
 * (looking back) and sums it up. One small AI call each.
 */
export function HighlightButton({ recordingId }: { recordingId: string }) {
  const t = useTranslations("recording.highlights");
  const { currentTime } = usePlayer();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await highlightMoment(recordingId, Math.round(currentTime));
          if ("ok" in r) toast.success(t("saved", { title: r.ok.title }));
          else toast.error(t(`errors.${r.error}`));
        })
      }
      aria-label={t("button")}
      title={t("hint")}
      className="flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-60"
    >
      {pending ? (
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <Highlighter className="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden />
      )}
      <span className="max-sm:sr-only">{t("button")}</span>
    </button>
  );
}

/** The recording's highlights, newest moments in order; tap the time to listen again. */
export function HighlightsList({ items }: { items: HighlightItem[] }) {
  const t = useTranslations("recording.highlights");
  const { seek, enabled } = usePlayer();
  const [pending, start] = useTransition();
  if (items.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-2xl border border-dashed px-4 py-3 text-sm text-muted-foreground">
        <Highlighter className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
        {t("empty")}
      </p>
    );
  }
  return (
    <section className="ont-card rounded-2xl p-5">
      <h2 className="flex items-center gap-2 text-sm font-medium">
        <Highlighter className="size-4 text-amber-600 dark:text-amber-400" aria-hidden />
        {t("title")}
        <span className="text-muted-foreground">({items.length})</span>
      </h2>
      <ul className="mt-3 space-y-3">
        {items.map((h) => (
          <li
            key={h.id}
            className="group rounded-xl border-l-4 border-amber-400 bg-amber-50/60 py-2.5 pr-2 pl-3 dark:bg-amber-400/[0.07]"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium">{h.title}</p>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  <Emph text={h.summary} />
                </p>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => start(() => deleteHighlight(h.id))}
                aria-label={t("delete")}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
            <button
              type="button"
              disabled={!enabled}
              onClick={() => seek(h.start)}
              className={cn(
                "mt-1.5 text-xs font-medium tabular-nums text-amber-800 hover:underline dark:text-amber-300",
                !enabled && "pointer-events-none",
              )}
            >
              {formatClock(h.start)} – {formatClock(h.end)}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

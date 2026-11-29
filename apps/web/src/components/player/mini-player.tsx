"use client";

import { Pause, Play, RotateCcw, RotateCw, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useGlobalPlayer } from "./global-player";

/**
 * "Now playing" while you browse elsewhere (WhatsApp/Spotify-style): a pill at the top on
 * mobile (between the round buttons), a floating card on desktop. Hidden on the recording's own
 * page, where the full player is.
 */
export function MiniPlayer() {
  const t = useTranslations("player");
  const { track, playing, currentTime, toggle, skip, close } = useGlobalPlayer();
  const pathname = usePathname();
  const visible = !!track && pathname !== `/recordings/${track.id}`;

  // Lets pages make room on mobile (e.g. the chat title moves aside).
  useEffect(() => {
    document.body.toggleAttribute("data-mini-player", visible);
    return () => document.body.removeAttribute("data-mini-player");
  }, [visible]);

  if (!visible || !track) return null;
  const progress = track.durationS > 0 ? Math.min(1, currentTime / track.durationS) : 0;
  const href = `/recordings/${track.id}`;

  return (
    <section
      aria-label={t("nowPlaying")}
      className={cn(
        "ont-glass ont-rise fixed z-40 overflow-hidden shadow-[var(--shadow-lift)]",
        // Mobile: pill between the floating menu / new buttons, respecting the notch.
        "inset-x-[68px] top-[calc(env(safe-area-inset-top)+10px)] h-11 rounded-full",
        // Desktop: floating card bottom-right.
        "md:inset-x-auto md:top-auto md:right-4 md:bottom-4 md:h-auto md:w-80 md:rounded-2xl",
      )}
    >
      <div className="flex h-full items-center gap-1 pr-1 pl-1.5 md:gap-2 md:p-3">
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? t("pause") : t("play")}
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background active:scale-95 md:size-9"
        >
          {playing ? (
            <Pause className="size-3.5" fill="currentColor" />
          ) : (
            <Play className="size-3.5 translate-x-px" fill="currentColor" />
          )}
        </button>
        <Link href={href} className="min-w-0 flex-1 px-1.5">
          <span className="block truncate text-sm font-medium leading-tight">{track.title}</span>
          <span className="block text-[11px] leading-tight text-muted-foreground tabular-nums">
            {formatClock(currentTime)} / {formatClock(track.durationS)}
          </span>
        </Link>
        <button
          type="button"
          onClick={() => skip(-15)}
          aria-label={t("back")}
          className="hidden size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground md:flex"
        >
          <RotateCcw className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => skip(15)}
          aria-label={t("forward")}
          className="hidden size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground md:flex"
        >
          <RotateCw className="size-4" />
        </button>
        <button
          type="button"
          onClick={close}
          aria-label={t("close")}
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-0.5 bg-foreground/10">
        <div
          className="h-full bg-foreground transition-[width] duration-300"
          style={{ width: `${progress * 100}%` }}
        />
      </div>
    </section>
  );
}

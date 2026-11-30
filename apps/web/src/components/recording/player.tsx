"use client";

import { Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { SPEEDS, type Track, useGlobalPlayer } from "@/components/player/global-player";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";

type PlayerApi = {
  /** False on a shared view without audio: minute links hide, seeking does nothing. */
  enabled: boolean;
  currentTime: number;
  playing: boolean;
  /** Jumps to `t` and plays (loads this recording into the app-wide player if needed). */
  seek: (t: number) => void;
  toggle: () => void;
  jump: (delta: number) => void;
  rate: number;
  setRate: (r: number) => void;
};

const PlayerContext = createContext<PlayerApi>({
  enabled: true,
  currentTime: 0,
  playing: false,
  seek: () => {},
  toggle: () => {},
  jump: () => {},
  rate: 1,
  setRate: () => {},
});
export const usePlayer = () => useContext(PlayerContext);

/** Deterministic pseudo-waveform (no audio decoding needed). */
function bars(seed: string, count: number) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Array.from({ length: count }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    const noise = (h % 1000) / 1000;
    return 0.25 + 0.75 * Math.abs(Math.sin(i * 0.37 + noise) * 0.6 + noise * 0.4);
  });
}

/**
 * This recording's view of the app-wide player. Playing here takes over the global player;
 * if another recording is playing, it keeps playing until you press play on this one.
 */
export function PlayerProvider({
  track,
  startAt,
  audio = true,
  children,
}: {
  track: Track;
  /** False when there's no audio to play (shared without audio). */
  audio?: boolean;
  /** Seconds to position the audio at (e.g. /recordings/:id?t=751, from a chat citation). */
  startAt?: number;
  children: ReactNode;
}) {
  const g = useGlobalPlayer();
  const isCurrent = g.track?.id === track.id;
  const [cue, setCue] = useState<number | null>(startAt ?? null);

  // Deep link: cue the cited moment. Take over the player only if nothing else is playing.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per recording/startAt
  useEffect(() => {
    if (startAt == null) return;
    setCue(startAt);
    if (!g.playing || isCurrent) g.load(track, { startAt });
  }, [track.id, startAt]);

  const api = useMemo<PlayerApi>(
    () => ({
      enabled: audio,
      currentTime: isCurrent ? g.currentTime : (cue ?? 0),
      playing: isCurrent && g.playing,
      seek: (t) => {
        if (!audio) return;
        setCue(null);
        if (isCurrent)
          g.seek(Math.max(0, t - 1), true); // a beat earlier for context
        else g.load(track, { startAt: Math.max(0, t - 1), autoplay: true });
      },
      toggle: () => {
        if (!audio) return;
        if (isCurrent) g.toggle();
        else g.load(track, { startAt: cue ?? undefined, autoplay: true });
      },
      jump: (d) => {
        if (isCurrent) g.skip(d);
      },
      rate: g.rate,
      setRate: g.setRate,
    }),
    [g, isCurrent, cue, track, audio],
  );
  return <PlayerContext.Provider value={api}>{children}</PlayerContext.Provider>;
}

export function AudioPlayer({
  durationS,
  seed,
  extra,
}: {
  durationS: number;
  seed: string;
  /** Extra control after the speed button (e.g. "Highlight"). */
  extra?: ReactNode;
}) {
  const t = useTranslations("recording.player");
  const { currentTime, playing, toggle, jump: skip, seek, rate, setRate } = usePlayer();
  const waveform = useMemo(() => bars(seed, 96), [seed]);
  const [scrub, setScrub] = useState<number | null>(null);
  const fraction = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
  };
  const progress = scrub ?? (durationS > 0 ? Math.min(1, currentTime / durationS) : 0);

  // Space toggles play/pause when not typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.code !== "Space" || /INPUT|TEXTAREA|BUTTON/.test(target.tagName)) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  const jump = (delta: number) => skip(delta);

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => jump(-15)}
        aria-label={t("back")}
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground max-sm:-mx-1"
      >
        <RotateCcw className="size-4" />
      </button>
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? t("pause") : t("play")}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-transform active:scale-95"
      >
        {playing ? (
          <Pause className="size-4" fill="currentColor" />
        ) : (
          <Play className="size-4 translate-x-px" fill="currentColor" />
        )}
      </button>
      <button
        type="button"
        onClick={() => jump(15)}
        aria-label={t("forward")}
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground max-sm:-mx-1"
      >
        <RotateCw className="size-4" />
      </button>
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("position")}
        aria-valuemin={0}
        aria-valuemax={Math.round(durationS)}
        aria-valuenow={Math.round(currentTime)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") jump(-5);
          if (e.key === "ArrowRight") jump(5);
        }}
        // Tap or drag (finger/mouse) to move through the audio; seek once on release.
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setScrub(fraction(e));
        }}
        onPointerMove={(e) => {
          if (scrub !== null) setScrub(fraction(e));
        }}
        onPointerUp={(e) => {
          if (scrub === null) return;
          seek(fraction(e) * durationS + 1);
          setScrub(null);
        }}
        onPointerCancel={() => setScrub(null)}
        className="flex h-10 min-w-0 flex-1 cursor-pointer touch-none items-center gap-px overflow-hidden select-none sm:gap-[2px]"
      >
        {waveform.map((h, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: static decorative bars
            key={i}
            className={cn(
              "w-full min-w-px rounded-full transition-colors max-sm:[&:nth-child(even)]:hidden",
              i / waveform.length < progress ? "bg-foreground" : "bg-foreground/20",
            )}
            style={{ height: `${Math.round(h * 100)}%` }}
          />
        ))}
      </div>
      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground sm:text-xs">
        {formatClock(scrub !== null ? scrub * durationS : currentTime)} / {formatClock(durationS)}
      </span>
      <button
        type="button"
        onClick={() =>
          setRate(
            SPEEDS[(SPEEDS.indexOf(rate as (typeof SPEEDS)[number]) + 1) % SPEEDS.length] ?? 1,
          )
        }
        aria-label={t("speed")}
        className="w-11 shrink-0 rounded-full border px-2 py-1 text-xs font-medium tabular-nums hover:bg-muted"
      >
        {rate}×
      </button>
      {extra}
    </div>
  );
}

/** Clickable `[mm:ss]` that jumps the player to that moment. */
export function Timestamp({ t, className }: { t: number | null | undefined; className?: string }) {
  const { seek, enabled } = usePlayer();
  if (t == null || !enabled) return null;
  return (
    <button
      type="button"
      onClick={() => seek(t)}
      className={cn(
        "rounded-md px-1 text-xs tabular-nums text-muted-foreground hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      {formatClock(t)}
    </button>
  );
}

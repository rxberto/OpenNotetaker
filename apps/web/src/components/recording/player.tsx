"use client";

import { Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";

type PlayerApi = { currentTime: number; playing: boolean; seek: (t: number) => void };
const PlayerContext = createContext<PlayerApi>({ currentTime: 0, playing: false, seek: () => {} });
export const usePlayer = () => useContext(PlayerContext);

const SPEEDS = [1, 1.25, 1.5, 2] as const;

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

export function PlayerProvider({
  src,
  startAt,
  children,
}: {
  src: string;
  /** Seconds to position the audio at on load (e.g. /recordings/:id?t=751). */
  startAt?: number;
  children: ReactNode;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);

  const seek = useCallback((t: number) => {
    const el = audio.current;
    if (!el) return;
    el.currentTime = Math.max(0, t - 1); // start a beat earlier for context
    void el.play();
  }, []);

  const api = useMemo(() => ({ currentTime, playing, seek }), [currentTime, playing, seek]);
  return (
    <PlayerContext.Provider value={api}>
      {/* biome-ignore lint/a11y/useMediaCaption: the transcript tab is the caption track */}
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          if (startAt && startAt > 0) {
            e.currentTarget.currentTime = startAt; // exact, so the cited segment is highlighted
            setCurrentTime(e.currentTarget.currentTime);
          }
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        className="hidden"
        data-player
      />
      {children}
    </PlayerContext.Provider>
  );
}

const el = () => document.querySelector<HTMLAudioElement>("audio[data-player]");

export function AudioPlayer({ durationS, seed }: { durationS: number; seed: string }) {
  const t = useTranslations("recording.player");
  const { currentTime, playing } = usePlayer();
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const waveform = useMemo(() => bars(seed, 96), [seed]);
  const progress = durationS > 0 ? Math.min(1, currentTime / durationS) : 0;

  useEffect(() => {
    const a = el();
    if (a) a.playbackRate = speed;
  }, [speed]);

  // Space toggles play/pause when not typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.code !== "Space" || /INPUT|TEXTAREA|BUTTON/.test(target.tagName)) return;
      e.preventDefault();
      const a = el();
      if (a) a.paused ? void a.play() : a.pause();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const jump = (delta: number) => {
    const a = el();
    if (a) a.currentTime = Math.max(0, Math.min(durationS, a.currentTime + delta));
  };

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => jump(-15)}
        aria-label={t("back")}
        className="hidden text-muted-foreground hover:text-foreground sm:block"
      >
        <RotateCcw className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => {
          const a = el();
          if (a) a.paused ? void a.play() : a.pause();
        }}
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
        className="hidden text-muted-foreground hover:text-foreground sm:block"
      >
        <RotateCw className="size-4" />
      </button>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Posición"
        aria-valuemin={0}
        aria-valuemax={Math.round(durationS)}
        aria-valuenow={Math.round(currentTime)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") jump(-5);
          if (e.key === "ArrowRight") jump(5);
        }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const a = el();
          if (a) a.currentTime = ((e.clientX - rect.left) / rect.width) * durationS;
        }}
        className="flex h-10 min-w-0 flex-1 cursor-pointer items-center gap-px overflow-hidden sm:gap-[2px]"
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
        {formatClock(currentTime)} / {formatClock(durationS)}
      </span>
      <button
        type="button"
        onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1)}
        aria-label={t("speed")}
        className="w-11 shrink-0 rounded-full border px-2 py-1 text-xs font-medium tabular-nums hover:bg-muted"
      >
        {speed}×
      </button>
    </div>
  );
}

/** Clickable `[mm:ss]` that jumps the player to that moment. */
export function Timestamp({ t, className }: { t: number | null | undefined; className?: string }) {
  const { seek } = usePlayer();
  if (t == null) return null;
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

"use client";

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

export type Track = {
  /** Recording id. */
  id: string;
  title: string;
  src: string;
  durationS: number;
  /** Shown under the title on the lock screen (e.g. the date). */
  subtitle?: string;
};

export const SPEEDS = [1, 1.25, 1.5, 2] as const;

type GlobalPlayerApi = {
  track: Track | null;
  currentTime: number;
  playing: boolean;
  rate: number;
  /** Makes `track` the current one. startAt: seconds (else the remembered position). */
  load: (track: Track, opts?: { startAt?: number; autoplay?: boolean }) => void;
  toggle: () => void;
  seek: (t: number, play?: boolean) => void;
  skip: (delta: number) => void;
  setRate: (rate: number) => void;
  close: () => void;
};

const GlobalPlayerContext = createContext<GlobalPlayerApi | null>(null);

export function useGlobalPlayer(): GlobalPlayerApi {
  const ctx = useContext(GlobalPlayerContext);
  if (!ctx) throw new Error("useGlobalPlayer outside GlobalPlayerProvider");
  return ctx;
}

// Per-viewer conveniences only: storage can be unavailable (private mode), never required.
const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {}
  },
};
const posKey = (id: string) => `ont:pos:${id}`;

/** Where to resume: the remembered position, unless it's at the very start or end. */
export function resumePosition(saved: string | null, durationS: number): number {
  const t = Number(saved);
  if (!Number.isFinite(t) || t < 10 || (durationS > 0 && t > durationS - 10)) return 0;
  return t;
}

/**
 * One audio element for the whole app (like WhatsApp/Spotify): playback continues while you
 * move between pages, a mini-player shows it, and the OS gets lock-screen / headset / control
 * centre controls through the Media Session API. Background playback after locking the phone
 * depends on the platform (reliable on Android/desktop; limited for iOS home-screen apps).
 */
export function GlobalPlayerProvider({ children }: { children: ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null);
  const pendingStart = useRef<number | null>(null);
  const autoplay = useRef(false);
  const lastSaved = useRef(0);
  const [track, setTrack] = useState<Track | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRateState] = useState(1);

  useEffect(() => {
    const saved = Number(store.get("ont:rate"));
    if ((SPEEDS as readonly number[]).includes(saved)) setRateState(saved);
  }, []);

  const savePosition = useCallback(
    (force = false) => {
      const a = audio.current;
      if (!a || !track) return;
      const now = Date.now();
      if (!force && now - lastSaved.current < 5000) return;
      lastSaved.current = now;
      store.set(posKey(track.id), a.currentTime > 0 ? String(Math.floor(a.currentTime)) : null);
    },
    [track],
  );

  const load = useCallback<GlobalPlayerApi["load"]>(
    (next, opts = {}) => {
      const a = audio.current;
      if (!a) return;
      if (track?.id === next.id) {
        if (opts.startAt != null) a.currentTime = opts.startAt;
        if (opts.autoplay) void a.play();
        return;
      }
      savePosition(true);
      pendingStart.current =
        opts.startAt ?? resumePosition(store.get(posKey(next.id)), next.durationS);
      autoplay.current = !!opts.autoplay;
      setCurrentTime(pendingStart.current);
      setTrack(next);
      a.src = next.src;
      a.load();
      // iOS only allows play() inside the user gesture: call it now, not after metadata.
      if (opts.autoplay) void a.play().catch(() => {});
    },
    [track, savePosition],
  );

  const toggle = useCallback(() => {
    const a = audio.current;
    if (!a || !track) return;
    a.paused ? void a.play() : a.pause();
  }, [track]);

  const seek = useCallback((t: number, play = false) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = Math.max(0, t);
    setCurrentTime(a.currentTime);
    if (play) void a.play();
  }, []);

  const skip = useCallback((delta: number) => {
    const a = audio.current;
    if (!a) return;
    const max = Number.isFinite(a.duration) ? a.duration : Number.POSITIVE_INFINITY;
    a.currentTime = Math.max(0, Math.min(max, a.currentTime + delta));
  }, []);

  const setRate = useCallback((r: number) => {
    setRateState(r);
    store.set("ont:rate", String(r));
  }, []);

  const close = useCallback(() => {
    const a = audio.current;
    savePosition(true);
    if (a) {
      a.pause();
      a.removeAttribute("src");
      a.load();
    }
    setTrack(null);
    setPlaying(false);
    if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
  }, [savePosition]);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = rate;
  }, [rate]);

  // Media Session: lock screen, control centre, headset and car controls.
  useEffect(() => {
    if (!("mediaSession" in navigator) || !track) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({
      title: track.title,
      artist: track.subtitle ?? "OpenNotetaker",
      album: "OpenNotetaker",
      artwork: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    });
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => void audio.current?.play()],
      ["pause", () => audio.current?.pause()],
      ["stop", () => close()],
      ["seekbackward", (d) => skip(-(d.seekOffset ?? 15))],
      ["seekforward", (d) => skip(d.seekOffset ?? 15)],
      [
        "seekto",
        (d) => {
          const a = audio.current;
          if (!a || d.seekTime == null) return;
          if (d.fastSeek && "fastSeek" in a) a.fastSeek(d.seekTime);
          else a.currentTime = d.seekTime;
        },
      ],
    ];
    for (const [action, handler] of handlers) {
      try {
        ms.setActionHandler(action, handler);
      } catch {} // action not supported on this platform
    }
    return () => {
      for (const [action] of handlers) {
        try {
          ms.setActionHandler(action, null);
        } catch {}
      }
    };
  }, [track, skip, close]);

  const syncPosition = useCallback(() => {
    const a = audio.current;
    if (!a || !("mediaSession" in navigator) || !Number.isFinite(a.duration)) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: a.duration,
        playbackRate: a.playbackRate,
        position: Math.min(a.currentTime, a.duration),
      });
    } catch {}
  }, []);

  // Save the position when the app goes to the background or closes.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && savePosition(true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", () => savePosition(true));
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [savePosition]);

  const api = useMemo(
    () => ({ track, currentTime, playing, rate, load, toggle, seek, skip, setRate, close }),
    [track, currentTime, playing, rate, load, toggle, seek, skip, setRate, close],
  );

  return (
    <GlobalPlayerContext.Provider value={api}>
      {/* biome-ignore lint/a11y/useMediaCaption: the transcript is the caption track */}
      <audio
        ref={audio}
        preload="metadata"
        playsInline
        className="hidden"
        data-player
        onLoadedMetadata={(e) => {
          const a = e.currentTarget;
          a.playbackRate = rate;
          if (pendingStart.current) a.currentTime = pendingStart.current;
          pendingStart.current = null;
          syncPosition();
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
          savePosition();
        }}
        onPlay={() => {
          setPlaying(true);
          if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
          syncPosition();
        }}
        onPause={() => {
          setPlaying(false);
          savePosition(true);
          if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
          syncPosition();
        }}
        onSeeked={syncPosition}
        onRateChange={syncPosition}
        onEnded={() => {
          if (track) store.set(posKey(track.id), null); // finished: next time starts over
        }}
      />
      {children}
    </GlobalPlayerContext.Provider>
  );
}

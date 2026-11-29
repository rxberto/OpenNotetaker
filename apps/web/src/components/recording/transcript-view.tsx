"use client";

import type { TimedSegment } from "@opennotetaker/audio";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import { usePlayer } from "./player";
import { SpeakerNameDialog } from "./speaker-name-dialog";
import type { SpeakerInfo } from "./speakers";

type Turn = { speaker: string; start: number; segments: TimedSegment[] };

function toTurns(segments: TimedSegment[]): Turn[] {
  const turns: Turn[] = [];
  for (const s of segments) {
    const last = turns.at(-1);
    if (last && last.speaker === s.speaker) last.segments.push(s);
    else turns.push({ speaker: s.speaker, start: s.start, segments: [s] });
  }
  return turns;
}

export function TranscriptView({
  segments,
  speakers,
  source = null,
  recordingId,
  userNames = {},
  me = null,
}: {
  segments: TimedSegment[];
  speakers: Record<string, SpeakerInfo>;
  source?: { provider: string; route: string | null } | null;
  /** When set, speaker names can be edited (tap the name). */
  recordingId?: string;
  /** Names the user already gave in this recording (label → name). */
  userNames?: Record<string, string>;
  /** The signed-in user's name, offered as "that's me". */
  me?: string | null;
}) {
  const t = useTranslations("recording.transcript");
  const { currentTime, seek } = usePlayer();
  const [query, setQuery] = useState("");
  const [naming, setNaming] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () => (q ? segments.filter((s) => s.text.toLowerCase().includes(q)) : segments),
    [segments, q],
  );
  const turns = useMemo(() => toTurns(filtered), [filtered]);
  const list = useRef<HTMLOListElement>(null);
  const scrolled = useRef(false);

  // Deep link (?t=): bring the cited moment into view once, when the audio is positioned there.
  useEffect(() => {
    if (scrolled.current || currentTime <= 0) return;
    scrolled.current = true;
    list.current?.querySelector("[data-active]")?.scrollIntoView({ block: "center" });
  }, [currentTime]);

  if (segments.length === 0) return <p className="text-sm text-muted-foreground">{t("empty")}</p>;

  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2 rounded-full border bg-card px-4 py-2">
        <Search className="size-4 text-muted-foreground" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("search")}
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </label>
      {source && (
        <p className="text-xs text-muted-foreground">
          {t("source", {
            provider: t.has(`providers.${source.provider}`)
              ? t(`providers.${source.provider}`)
              : source.provider,
          })}
          {source.route && source.route !== "primary" && t.has(`routes.${source.route}`)
            ? ` · ${t(`routes.${source.route}`)}`
            : ""}
        </p>
      )}
      {turns.length === 0 && <p className="text-sm text-muted-foreground">{t("noResults")}</p>}
      <ol ref={list} className="space-y-5">
        {turns.map((turn) => {
          const info = speakers[turn.speaker];
          return (
            <li
              key={`${turn.speaker}-${turn.start}`}
              className="grid gap-1 sm:grid-cols-[140px_1fr] sm:gap-4"
            >
              <div className="flex items-center gap-2 sm:flex-col sm:items-start sm:gap-0.5">
                {recordingId ? (
                  <button
                    type="button"
                    onClick={() => setNaming(turn.speaker)}
                    title={t("speakerName.hint")}
                    className={cn(
                      "-mx-1 flex items-center gap-1.5 rounded-md px-1 text-left text-sm font-medium hover:bg-muted/70",
                      info?.color.text,
                    )}
                  >
                    <span className={cn("size-2 rounded-full", info?.color.dot)} />
                    {info?.name ?? turn.speaker}
                  </button>
                ) : (
                  <span
                    className={cn(
                      "flex items-center gap-1.5 text-sm font-medium",
                      info?.color.text,
                    )}
                  >
                    <span className={cn("size-2 rounded-full", info?.color.dot)} />
                    {info?.name ?? turn.speaker}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => seek(turn.start)}
                  className="text-xs tabular-nums text-muted-foreground hover:text-foreground"
                >
                  {formatClock(turn.start)}
                </button>
              </div>
              <p className="text-[15px] leading-relaxed">
                {turn.segments.map((s) => {
                  const active = currentTime >= s.start && currentTime < s.end;
                  return (
                    <button
                      type="button"
                      key={`${s.start}-${s.end}`}
                      onClick={() => seek(s.start)}
                      data-active={active || undefined}
                      className={cn(
                        "rounded px-0.5 text-left transition-colors hover:bg-muted",
                        active && "bg-foreground/10",
                      )}
                    >
                      {s.text}{" "}
                    </button>
                  );
                })}
              </p>
            </li>
          );
        })}
      </ol>
      {recordingId && naming && (
        <SpeakerNameDialog
          recordingId={recordingId}
          label={naming}
          current={speakers[naming]?.name ?? naming}
          named={!!userNames[naming]}
          suggestions={[
            ...new Set(
              [me, ...Object.values(userNames), ...Object.values(speakers).map((s) => s.name)]
                .filter((n): n is string => !!n && n !== speakers[naming]?.name)
                .filter((n) => !/^(Hablante|Speaker) /.test(n)),
            ),
          ].slice(0, 6)}
          open
          me={me}
          onOpenChange={(o) => !o && setNaming(null)}
        />
      )}
    </div>
  );
}

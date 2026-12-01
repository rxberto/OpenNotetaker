"use client";

import type { TimedSegment } from "@opennotetaker/audio";
import { PencilLine, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PhotoCard, type PhotoItem } from "./photos";
import { usePlayer } from "./player";
import { SpeakerNameDialog } from "./speaker-name-dialog";
import type { SpeakerInfo } from "./speakers";
import { CorrectBanner, SegmentEditor } from "./transcript-edit";

type Turn = { speaker: string; start: number; segments: TimedSegment[] };
export type Chapter = { name: string; start: number };

/** Index of the chapter `t` falls in (the last one that started at or before it). */
function chapterAt(chapters: Chapter[], t: number) {
  let idx = -1;
  for (let i = 0; i < chapters.length; i++) if ((chapters[i]?.start ?? 0) <= t + 0.5) idx = i;
  return idx;
}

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
  chapters: rawChapters = [],
  highlights = [],
  photos = [],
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
  /** The analysis topics, shown as chapters (index + dividers in the text). */
  chapters?: Chapter[];
  /** The user's highlights: their spans are marked in the text. */
  highlights?: { start: number; end: number }[];
  /** Photos placed on the timeline: shown after the turn they were taken in. */
  photos?: PhotoItem[];
}) {
  const t = useTranslations("recording.transcript");
  const { currentTime, seek } = usePlayer();
  const [query, setQuery] = useState("");
  const [naming, setNaming] = useState<string | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [editing, setEditing] = useState<TimedSegment | null>(null);
  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () => (q ? segments.filter((s) => s.text.toLowerCase().includes(q)) : segments),
    [segments, q],
  );
  const turns = useMemo(() => toTurns(filtered), [filtered]);
  const list = useRef<HTMLOListElement>(null);
  const chapters = useMemo(() => [...rawChapters].sort((a, b) => a.start - b.start), [rawChapters]);
  const withChapters = chapters.length > 1;
  const playing = withChapters ? chapterAt(chapters, currentTime) : -1;
  const goToChapter = (i: number) => {
    const c = chapters[i];
    if (!c) return;
    setQuery("");
    seek(c.start + 1); // seek() rewinds a second for context
    requestAnimationFrame(() =>
      document
        .getElementById(`chapter-${i}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };
  const scrolled = useRef(false);

  // Deep link (?t=): bring the cited moment into view once, when the audio is positioned there.
  useEffect(() => {
    if (scrolled.current || currentTime <= 0) return;
    scrolled.current = true;
    list.current?.querySelector("[data-active]")?.scrollIntoView({ block: "center" });
  }, [currentTime]);

  if (segments.length === 0) return <p className="text-sm text-muted-foreground">{t("empty")}</p>;

  const chapterIndex = withChapters && (
    <nav aria-label={t("chapters")} className="max-lg:-mx-1">
      <p className="mb-2 hidden text-xs font-medium tracking-wide text-muted-foreground uppercase lg:block">
        {t("chapters")}
      </p>
      <ol className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] lg:flex-col lg:gap-0.5 lg:overflow-visible [&::-webkit-scrollbar]:hidden">
        {chapters.map((c, i) => (
          <li key={`${c.start}-${c.name}`} className="shrink-0">
            <button
              type="button"
              onClick={() => goToChapter(i)}
              aria-current={playing === i ? "time" : undefined}
              className={cn(
                "flex items-baseline gap-2 rounded-full border px-3 py-1 text-left text-[13px] whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:w-full lg:rounded-lg lg:border-0 lg:px-2 lg:py-1.5 lg:whitespace-normal",
                playing === i && "bg-muted font-medium text-foreground",
              )}
            >
              <span className="text-xs tabular-nums underline-offset-2 lg:underline">
                {formatClock(c.start)}
              </span>
              <span>{c.name}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );

  return (
    <div
      className={cn(
        "gap-4 lg:gap-8",
        withChapters
          ? "grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_240px]"
          : "block",
      )}
    >
      {withChapters && (
        <div className="min-w-0 lg:order-last">
          <div className="lg:sticky lg:top-24">{chapterIndex}</div>
        </div>
      )}
      <div className="min-w-0 space-y-4">
        <div className="flex items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border bg-card px-4 py-2">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("search")}
              className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>
          {recordingId && (
            <Button
              variant={correcting ? "default" : "outline"}
              size="sm"
              className="shrink-0 rounded-full"
              onClick={() => setCorrecting((c) => !c)}
            >
              <PencilLine /> <span className="max-sm:sr-only">{t("correct")}</span>
            </Button>
          )}
        </div>
        {recordingId && correcting && <CorrectBanner recordingId={recordingId} />}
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
          {turns.map((turn, n) => {
            const info = speakers[turn.speaker];
            const ch = withChapters && !q ? chapterAt(chapters, turn.start) : -1;
            const prev = n > 0 && ch >= 0 ? chapterAt(chapters, turns[n - 1]?.start ?? 0) : -1;
            const newChapter = ch >= 0 && (n === 0 || ch !== prev);
            return (
              <li key={`${turn.speaker}-${turn.start}`} className="space-y-5">
                {newChapter && (
                  <h3
                    id={`chapter-${ch}`}
                    className="flex scroll-mt-24 items-center gap-3 pt-2 text-sm font-medium"
                  >
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {formatClock(chapters[ch]?.start ?? 0)}
                    </span>
                    {chapters[ch]?.name}
                    <span className="h-px flex-1 bg-border" />
                  </h3>
                )}
                <div className="grid gap-1 sm:grid-cols-[140px_1fr] sm:gap-4">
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
                      const marked = highlights.some((h) => s.end > h.start && s.start < h.end);
                      return (
                        <button
                          type="button"
                          key={`${s.start}-${s.end}`}
                          onClick={() => (correcting ? setEditing(s) : seek(s.start))}
                          data-active={active || undefined}
                          className={cn(
                            "rounded px-0.5 text-left transition-colors hover:bg-muted",
                            marked && "bg-amber-200/50 dark:bg-amber-400/20",
                            active && "bg-foreground/10",
                          )}
                        >
                          {s.text}{" "}
                        </button>
                      );
                    })}
                  </p>
                </div>
                {!q &&
                  photos
                    .filter(
                      (p) =>
                        (n === 0 || p.t >= turn.start) &&
                        (n === turns.length - 1 || p.t < (turns[n + 1]?.start ?? Infinity)),
                    )
                    .map((p) => <PhotoCard key={p.id} photo={p} readOnly={!recordingId} />)}
              </li>
            );
          })}
        </ol>
        {recordingId && editing && (
          <SegmentEditor
            recordingId={recordingId}
            segment={editing}
            onClose={() => setEditing(null)}
          />
        )}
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
    </div>
  );
}

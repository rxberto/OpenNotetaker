import {
  type ConversationDynamics,
  conversationDynamics,
  type SpeakerStats,
  type TimedSegment,
} from "@opennotetaker/audio";
import type { StoredAnalysis } from "@opennotetaker/prompts";
import { plainText } from "./emphasis";
import { formatClock, formatDateTime, formatDay, formatDuration, formatIsoDate } from "./format";
import { reportLabels } from "./labels";
import type { PdfData } from "./pdf/recording-pdf";

/** Everything a report needs, as read from the database (web route and worker alike). */
export interface ReportSource {
  title: string;
  recordedAt: Date;
  durationS: number | null;
  language: string | null;
  analysis: StoredAnalysis | null;
  stats: (SpeakerStats & { dynamics?: ConversationDynamics }) | null;
  segments: TimedSegment[];
  tasks: { text: string; owner: string | null; dueDate: string | null; done: boolean }[];
  /** Names the user gave to speakers (label → name); they win over the AI's suggestions. */
  speakerNames?: Record<string, string>;
}

/**
 * Speaker label → display name + colour slot. Chunk-suffixed labels (S1-2) resolve through the
 * analysis map; two labels with the same suggested name share a colour.
 */
export function speakerDirectory(
  labels: string[],
  analysis: StoredAnalysis | null,
  colors = 6,
  speakerWord = "Hablante",
  userNames: Record<string, string> = {},
): Map<string, { name: string; role: string | null; colorIndex: number }> {
  const byLabel = new Map(analysis?.speaker_map.map((s) => [s.label, s]) ?? []);
  const nameIndex = new Map<string, number>();
  const out = new Map<string, { name: string; role: string | null; colorIndex: number }>();
  for (const label of labels) {
    if (out.has(label)) continue;
    const mapped = byLabel.get(label);
    const name =
      userNames[label]?.trim() || mapped?.suggested_name || label.replace(/^S/, `${speakerWord} `);
    if (!nameIndex.has(name)) nameIndex.set(name, nameIndex.size);
    out.set(label, {
      name,
      role: mapped?.role ?? null,
      colorIndex: (nameIndex.get(name) ?? 0) % colors,
    });
  }
  return out;
}

/** Segments with the user's speaker names in place of raw labels (for the chat prompts). */
export function withSpeakerNames<T extends { speaker: string }>(
  segments: T[],
  names: Record<string, string> | null | undefined,
): T[] {
  if (!names || Object.keys(names).length === 0) return segments;
  return segments.map((s) =>
    names[s.speaker]?.trim() ? { ...s, speaker: names[s.speaker]?.trim() as string } : s,
  );
}

/** Speaker word for unnamed speakers ("Hablante 2" / "Speaker 2"). */
export const speakerWord = (locale?: string | null) => (locale === "en" ? "Speaker" : "Hablante");

/** Transcript speaker labels: S1, S2… (S1-2 when a long recording was split into parts). */
const SPEAKER_LABEL = /\bS\d{1,3}(?:-\d{1,3})?\b/g;
const WHOLE_LABEL = /^S\d{1,3}(?:-\d{1,3})?$/;
const KEEP_AS_STORED = new Set(["speaker_map", "meetings"]);

/** Label → display name, from a speakerDirectory (what the transcript shows). */
export function speakerNameMap(
  directory: ReadonlyMap<string, { name: string }>,
): Record<string, string> {
  return Object.fromEntries([...directory].map(([label, info]) => [label, info.name]));
}

/**
 * Label → name for a recording known by its analysis (lists, search, chat index): the user's
 * names, else the AI's suggestions, else "Hablante N". `labels` adds the transcript's own.
 */
export function analysisSpeakerNames(
  analysis: StoredAnalysis | null | undefined,
  userNames: Record<string, string> | null | undefined,
  word = "Hablante",
  labels: string[] = [],
): Record<string, string> {
  const all = new Set([
    ...labels,
    ...(analysis?.speaker_map.map((s) => s.label) ?? []),
    ...Object.keys(userNames ?? {}),
  ]);
  return speakerNameMap(speakerDirectory([...all], analysis ?? null, 6, word, userNames ?? {}));
}

/**
 * Speaker labels the model left in a sentence ("S1 propone…") → display names. Only labels
 * in `names` are touched, so "Galaxy S21" stays as it was written.
 */
export function nameSpeakers(text: string, names: Readonly<Record<string, string>>): string {
  return text.replace(SPEAKER_LABEL, (label) =>
    Object.hasOwn(names, label) ? (names[label] as string) : label,
  );
}

/**
 * A field that holds one person (a task owner): its name, or "Hablante 2" for a bare label
 * nobody named, or the text with any labels inside named.
 */
export function speakerField(
  value: string,
  names: Readonly<Record<string, string>>,
  word = "Hablante",
): string {
  const v = value.trim();
  if (Object.hasOwn(names, v)) return names[v] as string;
  if (WHOLE_LABEL.test(v)) return v.replace(/^S/, `${word} `);
  return nameSpeakers(value, names);
}

/**
 * The analysis as people read it: labels left in its text become display names (the speaker
 * a user renamed shows with that name). Kept as stored: `speaker_map` (names are looked up
 * there) and `meetings` (a meeting is matched by its content when it's added to the calendar).
 */
export function nameSpeakersInAnalysis<T>(
  analysis: T,
  names: Readonly<Record<string, string>>,
  word = "Hablante",
): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return speakerField(v, names, word);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, KEEP_AS_STORED.has(k) ? x : walk(x)]),
      );
    }
    return v;
  };
  return walk(analysis) as T;
}

/** The source with speakers named everywhere a reader sees them (analysis text, task owners). */
function readable(src: ReportSource, locale?: string | null) {
  const word = speakerWord(locale);
  const directory = speakerDirectory(
    [...new Set(src.segments.map((s) => s.speaker))],
    src.analysis,
    6,
    word,
    src.speakerNames,
  );
  const names = speakerNameMap(directory);
  return {
    directory,
    analysis: src.analysis && nameSpeakersInAnalysis(src.analysis, names, word),
    tasks: src.tasks.map((t) => ({ ...t, owner: t.owner && speakerField(t.owner, names, word) })),
  };
}

export function buildPdfData(
  src: ReportSource,
  opts: { timeZone: string; now?: Date; typeLabel?: string; locale?: string | null },
): PdfData {
  const R = reportLabels(opts.locale);
  const named = readable(src, opts.locale);
  const speakers = Object.fromEntries(
    [...named.directory].map(([label, info]) => [
      label,
      { name: info.name, colorIndex: info.colorIndex },
    ]),
  );
  return {
    title: src.title,
    typeLabel:
      opts.typeLabel ?? R.meetingTypes[src.analysis?.meeting_type ?? "other"] ?? R.untitled,
    dateLabel: formatDateTime(src.recordedAt, opts.timeZone, R.intl),
    durationLabel: formatDuration(src.durationS),
    generatedAt: formatDay(opts.now ?? new Date(), opts.timeZone, R.intl),
    analysis: named.analysis,
    stats: src.stats,
    dynamics:
      src.stats?.dynamics ??
      (src.segments.length > 0
        ? conversationDynamics(src.segments, src.language ?? src.analysis?.language ?? "es")
        : null),
    segments: src.segments,
    speakers,
    tasks: named.tasks,
  };
}

/** "Reunión semanal con Acme" → "reunion-semanal-con-acme" (ASCII, for file names). */
export function slugify(title: string, max = 60): string {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, max);
}

/** Markdown never carries model HTML: angle brackets are escaped, everything else is text. */
const md = (s: string) => plainText(s).replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The recording as a portable Markdown note (Obsidian/Notion friendly): front matter, summary,
 * tasks, deadlines, decisions, commitments, open questions and the full transcript.
 */
export function recordingMarkdown(
  src: ReportSource,
  opts: { timeZone: string; locale?: string | null },
): string {
  const R = reportLabels(opts.locale);
  const L = R.pdf;
  const named = readable(src, opts.locale);
  const a = named.analysis;
  const speakers = named.directory;
  const out: string[] = [];
  const yaml = (v: string) => JSON.stringify(v);
  out.push(
    "---",
    `title: ${yaml(src.title)}`,
    `date: ${src.recordedAt.toISOString()}`,
    `duration: ${yaml(formatDuration(src.durationS))}`,
    `type: ${yaml(R.meetingTypes[a?.meeting_type ?? "other"] ?? R.untitled)}`,
    "source: OpenNotetaker",
    "---",
    "",
    `# ${md(src.title)}`,
    "",
    `_${formatDateTime(src.recordedAt, opts.timeZone, R.intl)} · ${formatDuration(src.durationS)}_`,
    "",
  );
  const section = (title: string, lines: string[]) => {
    if (lines.length === 0) return;
    out.push(`## ${title}`, "", ...lines, "");
  };
  if (a) {
    section(L.tldr, [md(a.summary.tldr)]);
    section(
      L.keyPoints,
      a.summary.bullets.map((b) => `- ${md(b)}`),
    );
  }
  if (a?.report?.overview) section(L.report, [md(a.report.overview)]);
  for (const sec of a?.report?.sections ?? []) {
    section(md(sec.title), [
      ...(sec.intro ? [md(sec.intro), ""] : []),
      ...sec.points.map(
        (p) =>
          `- ${p.label ? `**${md(p.label)}:** ` : ""}${md(p.text)}${p.t != null ? ` _(${formatClock(p.t)})_` : ""}`,
      ),
    ]);
  }
  section(
    L.tasks,
    named.tasks.map((t) => {
      const meta = [t.owner, t.dueDate ? formatIsoDate(t.dueDate, R.intl) : null].filter(Boolean);
      return `- [${t.done ? "x" : " "}] ${md(t.text)}${meta.length ? ` — ${md(meta.join(" · "))}` : ""}`;
    }),
  );
  if (a) {
    section(
      L.deadlines,
      a.deadlines.map(
        (d) => `- **${md(d.date ? formatIsoDate(d.date, R.intl) : d.date_text)}** — ${md(d.text)}`,
      ),
    );
    section(
      L.decisions,
      a.decisions.map((d) => `- ${md(d.text)}`),
    );
    section(
      L.commitments,
      a.commitments.map(
        (c) => `- **${md(c.who)}**${c.to_whom ? ` → ${md(c.to_whom)}` : ""}: ${md(c.text)}`,
      ),
    );
    section(
      L.openQuestions,
      a.open_questions.map((q) => `- ${md(q)}`),
    );
  }
  section(
    L.transcript,
    src.segments.map(
      (s) =>
        `**[${formatClock(s.start)}] ${md(speakers.get(s.speaker)?.name ?? s.speaker)}:** ${md(s.text)}  `,
    ),
  );
  out.push(`---`, `_${L.generatedWith}_`, "");
  return out.join("\n");
}

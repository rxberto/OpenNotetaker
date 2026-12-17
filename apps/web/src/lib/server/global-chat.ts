import "server-only";
import type { TimedSegment } from "@opennotetaker/audio";
import { rankRecordings, schema } from "@opennotetaker/db";
import {
  type GlobalExcerpt,
  type GlobalIndexEntry,
  globalChatSystemPrompt,
  pickExcerpts,
  type StoredAnalysis,
} from "@opennotetaker/prompts";
import {
  analysisSpeakerNames,
  nameSpeakers,
  speakerField,
  withSpeakerNames,
} from "@opennotetaker/report";
import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { formatDay } from "@/lib/format";

export type ChatSource = { ref: string; recordingId: string; title: string };

const INDEX_SIZE = 20;
const EXCERPT_RECORDINGS = 4;

/**
 * Builds the grounding for one global question: a compact index of the latest recordings
 * (summary + open tasks) and transcript excerpts of the best-matching ones. Each recording gets
 * a short ref (R1…) that the model cites and the UI turns into links.
 */
export async function buildGlobalContext(
  userId: string,
  question: string,
  settings: {
    persona?: string | null;
    useCases?: string[];
    contextProfile?: string;
    glossary?: string[];
  } | null,
  timeZone: string,
  /** Only these recordings (the user picked them in the composer); null/empty = all. */
  scope?: string[] | null,
) {
  const db = getDb();
  const scoped = !!scope?.length;
  const [latest, ranked] = await Promise.all([
    db.query.recordings.findMany({
      where: and(
        eq(schema.recordings.userId, userId),
        eq(schema.recordings.status, "done"),
        ...(scoped ? [inArray(schema.recordings.id, scope as string[])] : []),
      ),
      orderBy: desc(schema.recordings.recordedAt),
      limit: INDEX_SIZE,
      columns: { id: true, title: true, recordedAt: true, createdAt: true, speakerNames: true },
    }),
    rankRecordings(db, userId, question, EXCERPT_RECORDINGS, scope ?? undefined),
  ]);

  const extraIds = ranked
    .map((r) => r.recordingId)
    .filter((id) => !latest.some((l) => l.id === id));
  const extra = extraIds.length
    ? await db.query.recordings.findMany({
        where: and(eq(schema.recordings.userId, userId), inArray(schema.recordings.id, extraIds)),
        columns: { id: true, title: true, recordedAt: true, createdAt: true, speakerNames: true },
      })
    : [];
  const recs = [...latest, ...extra];
  const ids = recs.map((r) => r.id);
  if (ids.length === 0) {
    return {
      system: globalChatSystemPrompt({
        today: formatDay(new Date(), timeZone),
        index: [],
        excerpts: [],
        ...settings,
      }),
      sources: [] as ChatSource[],
    };
  }

  // Scoped to 1–4 recordings: always read all of them (more text each when there are fewer).
  const excerptIds =
    scoped && latest.length <= EXCERPT_RECORDINGS
      ? latest.map((r) => r.id)
      : ranked.map((r) => r.recordingId);
  const excerptChars = scoped ? Math.floor(24_000 / Math.max(1, excerptIds.length)) : 6000;
  const [analyses, tasks, transcripts] = await Promise.all([
    db.query.analyses.findMany({
      where: inArray(schema.analyses.recordingId, ids),
      orderBy: desc(schema.analyses.createdAt),
      columns: { recordingId: true, data: true },
    }),
    db.query.actionItems.findMany({
      where: and(
        inArray(schema.actionItems.recordingId, ids),
        eq(schema.actionItems.status, "open"),
      ),
      columns: { recordingId: true, text: true, owner: true, dueDate: true },
    }),
    excerptIds.length
      ? db.query.transcripts.findMany({
          where: inArray(schema.transcripts.recordingId, excerptIds),
          orderBy: desc(schema.transcripts.createdAt),
          columns: { recordingId: true, segments: true },
        })
      : Promise.resolve([]),
  ]);

  const analysisOf = (id: string) =>
    analyses.find((a) => a.recordingId === id)?.data as StoredAnalysis | undefined;
  const segmentsOf = (id: string) =>
    transcripts.find((t) => t.recordingId === id)?.segments as TimedSegment[] | undefined;
  // Each recording's speakers by the names its transcript shows: the model never sees "S1".
  const namesOf = (r: (typeof recs)[number]) =>
    analysisSpeakerNames(
      analysisOf(r.id),
      r.speakerNames,
      "Hablante",
      (segmentsOf(r.id) ?? []).map((s) => s.speaker),
    );

  const sources: ChatSource[] = [];
  const index: GlobalIndexEntry[] = recs.map((r, i) => {
    const ref = `R${i + 1}`;
    const analysis = analysisOf(r.id);
    const names = namesOf(r);
    const title = r.title ?? analysis?.title ?? "Grabación";
    sources.push({ ref, recordingId: r.id, title });
    return {
      ref,
      title,
      date: formatDay(r.recordedAt ?? r.createdAt, timeZone),
      tldr: analysis ? nameSpeakers(analysis.summary.tldr, names) : null,
      openTasks: tasks
        .filter((t) => t.recordingId === r.id)
        .slice(0, 6)
        .map(
          (t) =>
            `${t.text}${t.owner ? ` (${speakerField(t.owner, names)})` : ""}${t.dueDate ? ` · ${t.dueDate}` : ""}`,
        ),
    };
  });
  const excerpts: GlobalExcerpt[] = excerptIds.flatMap((id) => {
    const at = recs.findIndex((r) => r.id === id);
    const entry = index[at];
    const rec = recs[at];
    const segments = segmentsOf(id);
    if (!entry || !rec || !segments) return [];
    return [
      {
        ref: entry.ref,
        title: entry.title,
        date: entry.date,
        segments: pickExcerpts(withSpeakerNames(segments, namesOf(rec)), question, {
          maxChars: excerptChars,
        }),
      },
    ];
  });

  return {
    system: globalChatSystemPrompt({
      today: formatDay(new Date(), timeZone),
      index,
      excerpts,
      ...settings,
    }),
    sources,
  };
}

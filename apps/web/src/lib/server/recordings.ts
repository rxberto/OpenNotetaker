import "server-only";
import type { SpeakerStats, TimedSegment } from "@opennotetaker/audio";
import type { RecordingStatus } from "@opennotetaker/core";
import { rankRecordings, schema } from "@opennotetaker/db";
import {
  ANALYSIS_PROMPT_VERSION,
  type AnalysisV1,
  type StoredAnalysis,
} from "@opennotetaker/prompts";
import { analysisSpeakerNames, nameSpeakers, speakerField } from "@opennotetaker/report";
import { and, asc, desc, eq, inArray, isNull, sql, sum } from "drizzle-orm";
import { getDb } from "@/lib/db";

export const ACTIVE_STATUSES: RecordingStatus[] = [
  "discovered",
  "downloading",
  "stored",
  "transcribing",
  "transcribed",
  "analyzing",
];

/** Downloaded and waiting for the user's "Generate" (imported with automatic processing off). */
export const isAwaiting = (r: { status: RecordingStatus; awaitingGenerate: boolean }) =>
  r.awaitingGenerate && r.status === "stored";

/** Still moving through the pipeline on its own (one waiting for "Generate" is not). */
export const isProcessing = (r: { status: RecordingStatus; awaitingGenerate: boolean }) =>
  ACTIVE_STATUSES.includes(r.status) && !isAwaiting(r);

export interface RecordingSummary {
  id: string;
  title: string | null;
  status: RecordingStatus;
  /** Held until the user presses "Generate" (see isAwaiting). */
  awaitingGenerate: boolean;
  recordedAt: Date;
  durationS: number | null;
  tldr: string | null;
  meetingType: AnalysisV1["meeting_type"] | null;
  openTasks: number;
  pinned: boolean;
  /** Has a share (link and/or people). */
  shared: boolean;
}

export interface RecordingFilters {
  /** Free text: matches the title or the transcript (full-text search). */
  q?: string;
  /** [from, to) on the recording date. */
  from?: Date;
  to?: Date;
  /** Meeting type from the analysis (meeting, call, class, note…). */
  type?: string;
  /** Only recordings with open tasks. */
  withTasks?: boolean;
}

export async function listRecordings(
  userId: string,
  limit = 50,
  filters: RecordingFilters = {},
  /** Word for unnamed speakers in the summaries ("Hablante 2"). */
  speakerWord?: string,
): Promise<RecordingSummary[]> {
  const db = getDb();
  const R = schema.recordings;
  const when = sql`coalesce(${R.recordedAt}, ${R.createdAt})`;
  const q = filters.q?.trim().slice(0, 200);
  const textIds = q ? (await rankRecordings(db, userId, q, 200)).map((r) => r.recordingId) : [];
  const conditions = [
    eq(R.userId, userId),
    filters.from ? sql`${when} >= ${filters.from.toISOString()}::timestamptz` : undefined,
    filters.to ? sql`${when} < ${filters.to.toISOString()}::timestamptz` : undefined,
    q
      ? sql`(${R.title} ilike ${`%${q.replace(/[%_\\]/g, "\\$&")}%`}${
          textIds.length ? sql` or ${inArray(R.id, textIds)}` : sql``
        })`
      : undefined,
    filters.type
      ? sql`exists (select 1 from ${schema.analyses} a where a.recording_id = ${R.id} and a.data->>'meeting_type' = ${filters.type})`
      : undefined,
    filters.withTasks
      ? sql`exists (select 1 from ${schema.actionItems} ai where ai.recording_id = ${R.id} and ai.status = 'open')`
      : undefined,
  ].filter(Boolean);
  const rows = await db
    .select({
      id: schema.recordings.id,
      title: schema.recordings.title,
      status: schema.recordings.status,
      awaitingGenerate: schema.recordings.awaitingGenerate,
      recordedAt: schema.recordings.recordedAt,
      createdAt: schema.recordings.createdAt,
      durationS: schema.recordings.durationS,
      pinnedAt: schema.recordings.pinnedAt,
      speakerNames: schema.recordings.speakerNames,
      // Column refs in a select list aren't table-qualified by Drizzle: spell it out.
      shared: sql<boolean>`exists (select 1 from ${schema.recordingShares} s where s.recording_id = "recordings"."id")`,
    })
    .from(schema.recordings)
    .where(and(...conditions))
    // Pinned first (most recently pinned on top), then by date.
    .orderBy(
      sql`${schema.recordings.pinnedAt} desc nulls last`,
      desc(schema.recordings.recordedAt),
      desc(schema.recordings.createdAt),
    )
    .limit(limit);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const [analyses, tasks] = await Promise.all([
    db
      .select({ recordingId: schema.analyses.recordingId, data: schema.analyses.data })
      .from(schema.analyses)
      .where(inArray(schema.analyses.recordingId, ids))
      .orderBy(asc(schema.analyses.createdAt)),
    db
      .select({ recordingId: schema.actionItems.recordingId })
      .from(schema.actionItems)
      .where(
        and(inArray(schema.actionItems.recordingId, ids), eq(schema.actionItems.status, "open")),
      ),
  ]);
  const analysisById = new Map(analyses.map((a) => [a.recordingId, a.data as StoredAnalysis]));
  const openTasks = new Map<string, number>();
  for (const t of tasks) openTasks.set(t.recordingId, (openTasks.get(t.recordingId) ?? 0) + 1);

  return rows.map((r) => {
    const a = analysisById.get(r.id);
    return {
      id: r.id,
      title: r.title,
      status: r.status,
      awaitingGenerate: r.awaitingGenerate,
      recordedAt: r.recordedAt ?? r.createdAt,
      durationS: r.durationS,
      tldr: a
        ? nameSpeakers(a.summary.tldr, analysisSpeakerNames(a, r.speakerNames, speakerWord))
        : null,
      meetingType: a?.meeting_type ?? null,
      openTasks: openTasks.get(r.id) ?? 0,
      pinned: r.pinnedAt !== null,
      shared: !!r.shared,
    };
  });
}

export async function getRecordingDetail(userId: string, id: string) {
  const db = getDb();
  const recording = await db.query.recordings.findFirst({
    where: and(eq(schema.recordings.id, id), eq(schema.recordings.userId, userId)),
  });
  if (!recording) return null;

  const [transcript, analysis, actionItems, cost] = await Promise.all([
    db.query.transcripts.findFirst({
      where: eq(schema.transcripts.recordingId, id),
      orderBy: desc(schema.transcripts.createdAt),
      columns: { segments: true, language: true, provider: true, route: true },
    }),
    db.query.analyses.findFirst({
      where: eq(schema.analyses.recordingId, id),
      orderBy: desc(schema.analyses.createdAt),
      columns: { data: true, speakerStats: true, promptVersion: true },
    }),
    db.query.actionItems.findMany({
      where: eq(schema.actionItems.recordingId, id),
      orderBy: asc(schema.actionItems.createdAt),
    }),
    db
      .select({ total: sum(schema.usageLedger.costEur) })
      .from(schema.usageLedger)
      .where(eq(schema.usageLedger.recordingId, id)),
  ]);

  return {
    recording: { ...recording, recordedAt: recording.recordedAt ?? recording.createdAt },
    segments: (transcript?.segments ?? []) as TimedSegment[],
    /** Which speech-to-text provider produced the transcript and why (hybrid mode). */
    transcriptSource: transcript
      ? { provider: transcript.provider, route: transcript.route }
      : null,
    analysis: (analysis?.data ?? null) as StoredAnalysis | null,
    /** True when the stored analysis predates the current prompt version (no insights). */
    analysisOutdated: !!analysis && analysis.promptVersion !== ANALYSIS_PROMPT_VERSION,
    stats: (analysis?.speakerStats ?? null) as SpeakerStats | null,
    actionItems,
    costEur: Number(cost[0]?.total ?? 0),
  };
}

export type RecordingDetail = NonNullable<Awaited<ReturnType<typeof getRecordingDetail>>>;

export async function listIngestTokens(userId: string) {
  return getDb().query.ingestTokens.findMany({
    where: eq(schema.ingestTokens.userId, userId),
    orderBy: desc(schema.ingestTokens.createdAt),
    columns: {
      id: true,
      label: true,
      scope: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });
}

export async function getUserSettings(userId: string) {
  return (
    (await getDb().query.userSettings.findFirst({
      where: eq(schema.userSettings.userId, userId),
    })) ?? null
  );
}

/** Messages of the user's conversation with a recording (oldest first). */
export async function getRecordingChat(userId: string, recordingId: string) {
  const db = getDb();
  const chat = await db.query.chats.findFirst({
    where: and(eq(schema.chats.userId, userId), eq(schema.chats.recordingId, recordingId)),
    orderBy: desc(schema.chats.createdAt),
  });
  if (!chat) return [];
  return db.query.messages.findMany({
    where: eq(schema.messages.chatId, chat.id),
    orderBy: asc(schema.messages.createdAt),
    columns: { id: true, role: true, content: true },
  });
}

/** The user's conversations across all recordings, newest first. */
export async function listGlobalChats(userId: string, limit = 30) {
  return getDb().query.chats.findMany({
    where: and(eq(schema.chats.userId, userId), isNull(schema.chats.recordingId)),
    orderBy: desc(schema.chats.createdAt),
    limit,
    columns: { id: true, title: true, createdAt: true },
  });
}

/** One global conversation with its messages (sources included), or null if not the user's. */
export async function getGlobalChat(userId: string, chatId: string) {
  const db = getDb();
  const chat = await db.query.chats.findFirst({
    where: and(
      eq(schema.chats.id, chatId),
      eq(schema.chats.userId, userId),
      isNull(schema.chats.recordingId),
    ),
  });
  if (!chat) return null;
  const messages = await db.query.messages.findMany({
    where: eq(schema.messages.chatId, chat.id),
    orderBy: asc(schema.messages.createdAt),
    columns: { id: true, role: true, content: true, citations: true },
  });
  return { chat, messages };
}

/** Every action item of the user, with its recording, for the Tasks page. */
/**
 * Every task of the user, the owner as people read it: the name the user gave that speaker,
 * else the AI's suggestion, else "Hablante 2" (`word`), never a bare "S2".
 */
export async function listAllTasks(userId: string, word?: string) {
  const rows = await getDb()
    .select({
      id: schema.actionItems.id,
      text: schema.actionItems.text,
      owner: schema.actionItems.owner,
      dueDate: schema.actionItems.dueDate,
      status: schema.actionItems.status,
      createdAt: schema.actionItems.createdAt,
      recordingId: schema.recordings.id,
      recordingTitle: schema.recordings.title,
      speakerNames: schema.recordings.speakerNames,
      // Label → suggested name from the newest analysis (column refs spelled out: see above).
      suggested: sql<Record<string, string> | null>`(
        select jsonb_object_agg(sm->>'label', sm->>'suggested_name')
        from (
          select a.data from ${schema.analyses} a
          where a.recording_id = "recordings"."id"
          order by a.created_at desc limit 1
        ) latest, jsonb_array_elements(latest.data->'speaker_map') sm
        where coalesce(sm->>'suggested_name', '') <> ''
      )`,
    })
    .from(schema.actionItems)
    .innerJoin(schema.recordings, eq(schema.recordings.id, schema.actionItems.recordingId))
    .where(eq(schema.recordings.userId, userId))
    .orderBy(asc(schema.actionItems.dueDate), desc(schema.actionItems.createdAt));
  return rows.map(({ speakerNames, suggested, owner, ...task }) => {
    const names: Record<string, string> = { ...suggested };
    for (const [label, name] of Object.entries(speakerNames ?? {})) {
      if (name.trim()) names[label] = name.trim();
    }
    return { ...task, owner: owner && speakerField(owner, names, word) };
  });
}

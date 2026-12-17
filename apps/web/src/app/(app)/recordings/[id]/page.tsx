import { conversationDynamics } from "@opennotetaker/audio";
import { loadWebEnv } from "@opennotetaker/config";
import {
  nameSpeakersInAnalysis,
  speakerField,
  speakerNameMap,
  speakerWord,
} from "@opennotetaker/report";
import { Clock3, Euro, Users } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { AnalyticsView } from "@/components/recording/analytics-view";
import { EditableTitle } from "@/components/recording/editable-title";
import { GenerateCard } from "@/components/recording/generate-card";
import { HighlightButton, HighlightsList } from "@/components/recording/highlights";
import { Infographic } from "@/components/recording/infographic";
import { InsightsView } from "@/components/recording/insights-view";
import { NextMeetings } from "@/components/recording/next-meetings";
import { PhotoButton } from "@/components/recording/photos";
import { AudioPlayer, PlayerProvider } from "@/components/recording/player";
import { ProcessingState } from "@/components/recording/processing-state";
import { PdfButton, RecordingMenu } from "@/components/recording/recording-actions";
import { RecordingWorkspace } from "@/components/recording/recording-workspace";
import { ReportView } from "@/components/recording/report-view";
import { ShareButton } from "@/components/recording/share-dialog";
import { buildSpeakers } from "@/components/recording/speakers";
import { SummaryView } from "@/components/recording/summary-view";
import { TasksView } from "@/components/recording/tasks-view";
import { TranscriptView } from "@/components/recording/transcript-view";
import { AutoRefresh } from "@/components/recordings/auto-refresh";
import { StatusBadge } from "@/components/recordings/status-badge";
import { formatDateTime, formatDuration, formatEur } from "@/lib/format";
import { listHighlights } from "@/lib/server/highlights";
import { getIntlLocale } from "@/lib/server/locale";
import { listPhotos } from "@/lib/server/photos";
import {
  getRecordingChat,
  getRecordingDetail,
  isAwaiting,
  isProcessing,
} from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";
import {
  availableSttProviders,
  generateEstimateEur,
  retranscribeEstimateEur,
} from "@/lib/server/stt";

export const dynamic = "force-dynamic";

export default async function RecordingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { t: startParam } = await searchParams;
  const startAt = Number(startParam);
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const session = await auth();
  const me = session?.user?.name ?? null;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [detail, chat, highlights, photos] = await Promise.all([
    getRecordingDetail(userId, id),
    getRecordingChat(userId, id),
    listHighlights(userId, id),
    listPhotos(userId, id),
  ]);
  if (!detail) notFound();

  const t = await getTranslations();
  const { recording, analysisOutdated, segments, stats, actionItems, costEur } = detail;
  const stored = detail.analysis;
  // "Re-transcribe with the other provider": only with its key and a finished (or failed) recording.
  const current = detail.transcriptSource?.provider;
  const other = ["done", "failed"].includes(recording.status)
    ? (await availableSttProviders()).find((p) => p !== current)
    : undefined;
  const retranscribe =
    other && recording.durationS
      ? {
          provider: other,
          costLabel: formatEur(
            await retranscribeEstimateEur(other, recording.durationS, userId),
            await getIntlLocale(),
          ),
        }
      : null;
  const tz = loadWebEnv().DEFAULT_TIMEZONE;
  const lc = await getIntlLocale();
  const processing = isProcessing(recording);
  // Imported from Plaud with automatic processing off: waits for "Generate".
  const awaiting = isAwaiting(recording);
  const generateCost =
    awaiting && recording.durationS
      ? formatEur(await generateEstimateEur(recording.durationS, userId), lc)
      : null;
  const locale = await getLocale();
  const speakerMap = buildSpeakers(
    [...new Set(segments.map((s) => s.speaker))],
    stored,
    locale,
    recording.speakerNames,
  );
  const speakers = Object.fromEntries(speakerMap);
  // What people read never shows raw labels ("S1 propone…"): the names the transcript shows.
  const names = speakerNameMap(speakerMap);
  const word = speakerWord(locale);
  const analysis = stored && nameSpeakersInAnalysis(stored, names, word);
  const ownerName = (owner: string | null) => owner && speakerField(owner, names, word);
  const title = recording.title ?? analysis?.title ?? t("recording.untitled");
  // Older analyses predate dynamics: compute them on the fly (pure and cheap).
  const dynamics =
    stats?.dynamics ??
    (segments.length > 0
      ? conversationDynamics(segments, recording.language ?? analysis?.language ?? "es")
      : null);
  const people = new Set(Object.values(speakers).map((s) => s.name)).size;
  const dateLabel = formatDateTime(recording.recordedAt, tz, lc);
  const typeLabel = t(`meetingType.${analysis?.meeting_type ?? "other"}`);

  return (
    <PlayerProvider
      track={{
        id: recording.id,
        title,
        src: `/api/audio/${recording.id}`,
        durationS: recording.durationS ?? 0,
        subtitle: dateLabel,
      }}
      startAt={Number.isFinite(startAt) && startAt > 0 ? startAt : undefined}
    >
      <AutoRefresh active={processing || photos.some((p) => p.pending)} />
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 pb-16 max-md:pb-28 sm:px-8">
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="rounded-full border px-2 py-0.5">{typeLabel}</span>
              <span>{dateLabel}</span>
              <span className="inline-flex items-center gap-1">
                <Clock3 className="size-3" /> {formatDuration(recording.durationS)}
              </span>
              {people > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Users className="size-3" /> {t("recording.speakers", { count: people })}
                </span>
              )}
              {costEur > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Euro className="size-3" />{" "}
                  {t("recording.cost", { value: formatEur(costEur, lc) })}
                </span>
              )}
              {recording.status !== "done" && (
                <StatusBadge status={awaiting ? "awaiting" : recording.status} />
              )}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              <EditableTitle id={recording.id} title={title} />
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {recording.status === "done" && (
              <ShareButton
                recordingId={recording.id}
                title={title}
                me={{ name: me, email: session?.user?.email ?? null }}
              />
            )}
            {analysis && <PdfButton id={recording.id} />}
            <RecordingMenu
              id={recording.id}
              title={title}
              retranscribe={retranscribe}
              trimDurationS={recording.status === "done" ? recording.durationS : null}
            />
          </div>
        </header>

        {recording.durationS ? (
          <div className="z-20 border-b border-(--glass-border) bg-(--glass-bg) backdrop-blur-xl backdrop-saturate-150 max-md:fixed max-md:mb-0 max-md:inset-x-0 max-md:bottom-[calc(0px-var(--ios-gap,0px))] max-md:border-t max-md:border-b-0 max-md:px-3 max-md:pt-2 max-md:pb-[max(8px,env(safe-area-inset-bottom))] md:sticky md:top-0 md:-mx-8 md:px-8 md:py-2">
            <AudioPlayer
              durationS={recording.durationS}
              seed={recording.id}
              extra={
                recording.status === "done" && segments.length > 0 ? (
                  <>
                    <PhotoButton
                      recordingId={recording.id}
                      recordedAt={recording.recordedAt?.toISOString() ?? null}
                      durationS={recording.durationS}
                    />
                    <HighlightButton recordingId={recording.id} />
                  </>
                ) : null
              }
            />
          </div>
        ) : null}

        {awaiting ? (
          <GenerateCard id={recording.id} costLabel={generateCost} />
        ) : (
          recording.status !== "done" && (
            <ProcessingState
              id={recording.id}
              status={recording.status}
              errorKind={recording.errorKind}
              errorMsg={recording.errorMsg}
            />
          )
        )}

        {analysis ? (
          <RecordingWorkspace
            recordingId={recording.id}
            initialTab={Number.isFinite(startAt) && startAt > 0 ? "transcript" : "summary"}
            taskCount={actionItems.length}
            chat={chat.map((m) => ({ id: m.id, role: m.role, content: m.content }))}
            tabs={{
              summary: (
                <div className="space-y-5">
                  <NextMeetings
                    recordingId={recording.id}
                    title={title}
                    meetings={analysis.meetings ?? []}
                  />
                  <HighlightsList items={highlights} />
                  <SummaryView analysis={analysis} />
                </div>
              ),
              report: (
                <ReportView
                  recordingId={recording.id}
                  report={analysis.report}
                  outdated={analysisOutdated}
                  speakers={speakers}
                  items={actionItems.map((a) => ({
                    id: a.id,
                    text: a.text,
                    owner: ownerName(a.owner),
                    status: a.status,
                  }))}
                />
              ),
              insights: (
                <InsightsView
                  recordingId={recording.id}
                  insights={analysis.insights ?? []}
                  outdated={analysisOutdated}
                />
              ),
              tasks: (
                <TasksView
                  recording={{ id: recording.id, title }}
                  analysis={analysis}
                  timeZone={tz}
                  items={actionItems.map((a) => ({
                    id: a.id,
                    text: a.text,
                    owner: ownerName(a.owner),
                    dueDate: a.dueDate,
                    status: a.status,
                  }))}
                />
              ),
              infographic: (
                <Infographic
                  analysis={analysis}
                  stats={stats}
                  speakers={speakers}
                  meta={{ date: dateLabel, durationS: recording.durationS, type: typeLabel }}
                />
              ),
              transcript: (
                <TranscriptView
                  segments={segments}
                  speakers={speakers}
                  source={detail.transcriptSource}
                  recordingId={recording.id}
                  userNames={recording.speakerNames}
                  me={me}
                  highlights={highlights}
                  photos={photos}
                  chapters={analysis.topics.map((c) => ({ name: c.name, start: c.start }))}
                />
              ),
              analytics: (
                <AnalyticsView
                  analysis={analysis}
                  stats={stats}
                  speakers={speakers}
                  dynamics={dynamics}
                />
              ),
            }}
          />
        ) : segments.length > 0 ? (
          <TranscriptView
            segments={segments}
            speakers={speakers}
            source={detail.transcriptSource}
            recordingId={recording.id}
            userNames={recording.speakerNames}
            me={me}
          />
        ) : null}
      </div>
    </PlayerProvider>
  );
}

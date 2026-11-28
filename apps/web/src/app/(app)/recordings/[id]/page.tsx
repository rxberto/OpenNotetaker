import { conversationDynamics } from "@opennotetaker/audio";
import { loadWebEnv } from "@opennotetaker/config";
import { Clock3, Euro, Sparkles, Users } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AnalyticsView } from "@/components/recording/analytics-view";
import { Infographic } from "@/components/recording/infographic";
import { InsightsView } from "@/components/recording/insights-view";
import { AudioPlayer, PlayerProvider } from "@/components/recording/player";
import { ProcessingState } from "@/components/recording/processing-state";
import { PdfButton, RecordingMenu } from "@/components/recording/recording-actions";
import { buildSpeakers } from "@/components/recording/speakers";
import { SummaryView } from "@/components/recording/summary-view";
import { TasksView } from "@/components/recording/tasks-view";
import { TranscriptView } from "@/components/recording/transcript-view";
import { AutoRefresh } from "@/components/recordings/auto-refresh";
import { StatusBadge } from "@/components/recordings/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateTime, formatDuration, formatEur } from "@/lib/format";
import { ACTIVE_STATUSES, getRecordingDetail } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export default async function RecordingPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const detail = await getRecordingDetail(userId, id);
  if (!detail) notFound();

  const t = await getTranslations();
  const { recording, analysis, analysisOutdated, segments, stats, actionItems, costEur } = detail;
  const tz = loadWebEnv().DEFAULT_TIMEZONE;
  const processing = ACTIVE_STATUSES.includes(recording.status);
  const title = recording.title ?? analysis?.title ?? t("recording.untitled");
  const speakers = Object.fromEntries(
    buildSpeakers([...new Set(segments.map((s) => s.speaker))], analysis),
  );
  // Older analyses predate dynamics: compute them on the fly (pure and cheap).
  const dynamics =
    stats?.dynamics ??
    (segments.length > 0
      ? conversationDynamics(segments, recording.language ?? analysis?.language ?? "es")
      : null);
  const people = new Set(Object.values(speakers).map((s) => s.name)).size;
  const dateLabel = formatDateTime(recording.recordedAt, tz);
  const typeLabel = t(`meetingType.${analysis?.meeting_type ?? "other"}`);

  return (
    <PlayerProvider src={`/api/audio/${recording.id}`}>
      <AutoRefresh active={processing} />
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
                  <Euro className="size-3" /> {t("recording.cost", { value: formatEur(costEur) })}
                </span>
              )}
              {recording.status !== "done" && <StatusBadge status={recording.status} />}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              {title}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {analysis && <PdfButton id={recording.id} />}
            <RecordingMenu id={recording.id} title={title} />
          </div>
        </header>

        {recording.durationS ? (
          <div className="z-20 border-b bg-background/85 backdrop-blur max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:border-t max-md:border-b-0 max-md:px-3 max-md:pt-2 max-md:pb-[max(8px,env(safe-area-inset-bottom))] md:sticky md:top-0 md:-mx-8 md:px-8 md:py-2">
            <AudioPlayer durationS={recording.durationS} seed={recording.id} />
          </div>
        ) : null}

        {recording.status !== "done" && (
          <ProcessingState
            id={recording.id}
            status={recording.status}
            errorKind={recording.errorKind}
            errorMsg={recording.errorMsg}
          />
        )}

        {analysis ? (
          <Tabs defaultValue="summary" className="gap-5">
            <TabsList className="w-full justify-start overflow-x-auto sm:w-auto">
              <TabsTrigger value="summary">{t("recording.tabs.summary")}</TabsTrigger>
              <TabsTrigger value="insights">
                <Sparkles className="size-3.5" />
                {t("recording.tabs.insights")}
              </TabsTrigger>
              <TabsTrigger value="tasks">
                {t("recording.tabs.tasks")}
                {actionItems.length > 0 && (
                  <span className="ml-1 rounded-full bg-foreground/10 px-1.5 text-xs">
                    {actionItems.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="infographic">{t("recording.tabs.infographic")}</TabsTrigger>
              <TabsTrigger value="transcript">{t("recording.tabs.transcript")}</TabsTrigger>
              <TabsTrigger value="analytics">{t("recording.tabs.analytics")}</TabsTrigger>
            </TabsList>
            <TabsContent value="summary">
              <SummaryView analysis={analysis} />
            </TabsContent>
            <TabsContent value="insights">
              <InsightsView
                recordingId={recording.id}
                insights={analysis.insights ?? []}
                outdated={analysisOutdated}
              />
            </TabsContent>
            <TabsContent value="tasks">
              <TasksView
                analysis={analysis}
                timeZone={tz}
                items={actionItems.map((a) => ({
                  id: a.id,
                  text: a.text,
                  owner: a.owner,
                  dueDate: a.dueDate,
                  status: a.status,
                }))}
              />
            </TabsContent>
            <TabsContent value="infographic">
              <Infographic
                analysis={analysis}
                stats={stats}
                speakers={speakers}
                meta={{ date: dateLabel, durationS: recording.durationS, type: typeLabel }}
              />
            </TabsContent>
            <TabsContent value="transcript">
              <TranscriptView segments={segments} speakers={speakers} />
            </TabsContent>
            <TabsContent value="analytics">
              <AnalyticsView
                analysis={analysis}
                stats={stats}
                speakers={speakers}
                dynamics={dynamics}
              />
            </TabsContent>
          </Tabs>
        ) : segments.length > 0 ? (
          <TranscriptView segments={segments} speakers={speakers} />
        ) : null}
      </div>
    </PlayerProvider>
  );
}

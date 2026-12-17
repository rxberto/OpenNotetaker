import { loadWebEnv } from "@opennotetaker/config";
import { schema } from "@opennotetaker/db";
import {
  nameSpeakersInAnalysis,
  speakerField,
  speakerNameMap,
  speakerWord,
} from "@opennotetaker/report";
import { eq } from "drizzle-orm";
import { Clock3, Eye, Lock, Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { auth, signIn, signOut } from "@/auth";
import { BrandMark } from "@/components/brand-mark";
import { GlobalPlayerProvider } from "@/components/player/global-player";
import { Infographic } from "@/components/recording/infographic";
import { AudioPlayer, PlayerProvider } from "@/components/recording/player";
import { RecordingWorkspace, type TabKey } from "@/components/recording/recording-workspace";
import { ReportView } from "@/components/recording/report-view";
import { buildSpeakers } from "@/components/recording/speakers";
import { SummaryView } from "@/components/recording/summary-view";
import { TasksView } from "@/components/recording/tasks-view";
import { TranscriptView } from "@/components/recording/transcript-view";
import { Button } from "@/components/ui/button";
import { getDb } from "@/lib/db";
import { formatDateTime, formatDuration } from "@/lib/format";
import { getIntlLocale } from "@/lib/server/locale";
import { getRecordingDetail } from "@/lib/server/recordings";
import { resolveShare } from "@/lib/server/sharing";
import { redactForShare } from "@/lib/share-redact";
import { shareDecision } from "@/lib/sharing";
import { ViewBeacon } from "./view-beacon";

export const dynamic = "force-dynamic";

/** Shared pages are never indexed and never leak the title to link previews. */
export const metadata: Metadata = {
  title: "OpenNotetaker",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex w-full max-w-6xl items-center gap-2 px-4 pt-5 sm:px-8">
        <BrandMark className="size-7 rounded-lg [&_svg]:size-3.5" />
        <span className="text-sm font-medium">OpenNotetaker</span>
      </header>
      {children}
    </div>
  );
}

/**
 * A recording someone shared: read-only, only the parts the owner ticked, no chat (it would
 * spend the owner's money). "Restricted" shares ask for Google sign-in, only to check the email.
 */
export default async function SharedRecordingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const resolved = await resolveShare(token);
  if (!resolved) notFound();
  const { share, parts, people: sharedWith } = resolved;
  const session = await auth();
  const viewer = { userId: session?.user?.id ?? null, email: session?.user?.email ?? null };
  const t = await getTranslations();

  const decision = shareDecision(share, sharedWith, viewer);
  if (decision === "expired") {
    return (
      <Shell>
        <main className="mx-auto flex max-w-sm flex-col items-center gap-4 px-4 py-24 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-muted">
            <Clock3 className="size-5" />
          </span>
          <h1 className="text-xl font-semibold tracking-tight">{t("shared.expired.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("shared.expired.description")}</p>
        </main>
      </Shell>
    );
  }
  if (decision !== "ok") {
    return (
      <Shell>
        <main className="mx-auto flex max-w-sm flex-col items-center gap-4 px-4 py-24 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-muted">
            <Lock className="size-5" />
          </span>
          <h1 className="text-xl font-semibold tracking-tight">{t("shared.gate.title")}</h1>
          <p className="text-sm text-muted-foreground">
            {viewer.email
              ? t("shared.gate.wrongAccount", { email: viewer.email })
              : t("shared.gate.description")}
          </p>
          {viewer.email ? (
            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: `/s/${token}` });
              }}
            >
              <Button type="submit" variant="outline" className="rounded-full">
                {t("shared.gate.switch")}
              </Button>
            </form>
          ) : (
            <form
              action={async () => {
                "use server";
                await signIn("google", { redirectTo: `/s/${token}` });
              }}
            >
              <Button type="submit" className="rounded-full">
                {t("login.google")}
              </Button>
            </form>
          )}
          <p className="text-xs text-muted-foreground">{t("shared.gate.noAccount")}</p>
        </main>
      </Shell>
    );
  }

  const detail = await getRecordingDetail(share.userId, share.recordingId);
  if (!detail) notFound();
  const owner = await getDb().query.users.findFirst({
    where: eq(schema.users.id, share.userId),
    columns: { name: true },
  });
  const { recording, analysis: full, segments, stats, actionItems } = detail;
  const tz = loadWebEnv().DEFAULT_TIMEZONE;
  const lc = await getIntlLocale();
  const title = recording.title ?? full?.title ?? t("recording.untitled");
  const locale = await getLocale();
  const speakerMap = buildSpeakers(
    [...new Set(segments.map((s) => s.speaker))],
    full,
    locale,
    recording.speakerNames,
  );
  // Names and colours only: the AI's guessed roles are not shared.
  const speakers = Object.fromEntries(
    [...speakerMap].map(([label, info]) => [label, { ...info, role: null }]),
  );
  // Raw labels ("S1 propone…") read as the names the transcript shows.
  const names = speakerNameMap(speakerMap);
  const word = speakerWord(locale);
  // Only the ticked parts ever reach the browser (client props end up in the page payload).
  const analysis = full ? nameSpeakersInAnalysis(redactForShare(full, parts), names, word) : null;
  const people = new Set(Object.values(speakers).map((s) => s.name)).size;
  const dateLabel = formatDateTime(recording.recordedAt, tz, lc);
  const typeLabel = t(`meetingType.${full?.meeting_type ?? "other"}`);
  const items = (parts.tasks ? actionItems : []).map((a) => ({
    id: a.id,
    text: a.text,
    owner: a.owner && speakerField(a.owner, names, word),
    dueDate: a.dueDate,
    status: a.status,
  }));

  const tabs: Partial<Record<Exclude<TabKey, "chat">, React.ReactNode>> = {};
  if (analysis && parts.summary) tabs.summary = <SummaryView analysis={analysis} />;
  if (analysis && parts.report)
    tabs.report = (
      <ReportView
        recordingId=""
        report={analysis.report}
        outdated={false}
        items={items}
        speakers={speakers}
        readOnly
      />
    );
  if (analysis && parts.tasks)
    tabs.tasks = (
      <TasksView
        recording={{ id: "", title }}
        analysis={analysis}
        timeZone={tz}
        items={items}
        readOnly
      />
    );
  if (analysis && parts.infographic)
    tabs.infographic = (
      <Infographic
        analysis={analysis}
        stats={parts.infographic ? stats : null}
        speakers={speakers}
        meta={{ date: dateLabel, durationS: recording.durationS, type: typeLabel }}
      />
    );
  if (parts.transcript && segments.length > 0)
    tabs.transcript = (
      <TranscriptView
        segments={segments}
        speakers={speakers}
        chapters={full?.topics.map((c) => ({ name: c.name, start: c.start })) ?? []}
      />
    );

  const audio = parts.audio && !!recording.durationS && !!recording.audioRef;
  const restricted = share.access === "restricted";

  return (
    <GlobalPlayerProvider>
      <PlayerProvider
        track={{
          id: `shared-${share.id}`,
          title,
          src: `/api/s/${token}/audio`,
          durationS: recording.durationS ?? 0,
          subtitle: dateLabel,
        }}
        audio={audio}
      >
        <ViewBeacon token={token} />
        <Shell>
          <div
            className={`mx-auto w-full max-w-6xl space-y-6 px-4 pt-6 pb-16 sm:px-8 ${audio ? "max-md:pb-28" : ""}`}
          >
            <header className="space-y-2">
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
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
                {title}
              </h1>
              <p className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
                <Eye className="size-3.5" />
                {owner?.name ? t("shared.byOwner", { name: owner.name }) : t("shared.readOnly")}
                {restricted ? ` · ${t("shared.restricted")}` : ""}
              </p>
            </header>

            {audio ? (
              <div className="z-20 border-b border-(--glass-border) bg-(--glass-bg) backdrop-blur-xl backdrop-saturate-150 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:border-t max-md:border-b-0 max-md:px-3 max-md:pt-2 max-md:pb-[max(8px,env(safe-area-inset-bottom))] md:sticky md:top-0 md:-mx-8 md:px-8 md:py-2">
                <AudioPlayer durationS={recording.durationS ?? 0} seed={share.id} />
              </div>
            ) : null}

            {Object.keys(tabs).length > 0 ? (
              <RecordingWorkspace recordingId="" taskCount={items.length} tabs={tabs} />
            ) : (
              <p className="text-sm text-muted-foreground">{t("shared.nothing")}</p>
            )}
          </div>
        </Shell>
      </PlayerProvider>
    </GlobalPlayerProvider>
  );
}

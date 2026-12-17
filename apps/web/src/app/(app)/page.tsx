import { loadWebEnv } from "@opennotetaker/config";
import { schema } from "@opennotetaker/db";
import { speakerWord } from "@opennotetaker/report";
import { and, eq } from "drizzle-orm";
import { ArrowUpRight, CalendarClock, FileAudio, Radio, Sparkles } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { PlaudStatus } from "@/components/home/plaud-status";
import { RecordingFilters } from "@/components/home/recording-filters";
import { RecordingGroups } from "@/components/home/recording-groups";
import { AutoRefresh } from "@/components/recordings/auto-refresh";
import { UploadComposer } from "@/components/upload/upload-composer";
import { customRange, presetRange } from "@/lib/date-ranges";
import { getDb } from "@/lib/db";
import { dayPart, firstName } from "@/lib/greeting";
import { getIntlLocale } from "@/lib/server/locale";
import { isProcessing, listRecordings } from "@/lib/server/recordings";

const SUGGESTIONS = [
  { key: "upload", icon: FileAudio, href: "#upload" },
  { key: "plaud", icon: Radio, href: "/settings?tab=sources" },
  { key: "ask", icon: Sparkles, href: "/chat" },
  { key: "deadlines", icon: CalendarClock, href: "/tasks" },
] as const;

const PAGE = 30;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  const userId = session?.user?.id;
  const env = loadWebEnv();
  const t = await getTranslations("home");
  const lc = await getIntlLocale();
  const tz = env.DEFAULT_TIMEZONE;
  const name = firstName(session?.user?.name);
  const part = dayPart(new Date(), tz);

  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const date = one("date");
  const range =
    date === "today" || date === "week" || date === "month"
      ? presetRange(date, new Date(), tz)
      : date === "custom"
        ? customRange(one("from"), one("to"), tz)
        : {};
  const filters = {
    q: one("q"),
    ...range,
    type: one("type"),
    withTasks: one("tasks") === "1",
  };
  const filtered = !!(filters.q || date || filters.type || filters.withTasks);
  const limit = Math.min(Math.max(Number(one("n")) || PAGE, PAGE), 300);

  const [rows, plaud] = userId
    ? await Promise.all([
        listRecordings(userId, limit + 1, filters, speakerWord(await getLocale())),
        getDb().query.integrations.findFirst({
          where: and(
            eq(schema.integrations.userId, userId),
            eq(schema.integrations.provider, "plaud"),
          ),
          columns: { status: true, lastSyncAt: true },
        }),
      ])
    : [[], undefined];
  const hasMore = rows.length > limit;
  const recordings = rows.slice(0, limit);
  const processing = recordings.some(isProcessing);

  // Brand-new account without Plaud: the welcome screen with the big upload box.
  if (recordings.length === 0 && !filtered && !plaud) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-8 px-4 pb-16 max-md:justify-end max-md:gap-4 max-md:pb-28">
        <div className="space-y-2 max-md:hidden">
          <h1 className="text-3xl font-semibold tracking-tight max-md:text-2xl">
            {name ? t(`greeting.${part}`, { name }) : t(`greetingNoName.${part}`)}
          </h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>
        <div
          id="upload"
          className="scroll-mt-24 max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(0px-var(--ios-gap,0px))] max-md:z-20 max-md:bg-linear-to-t max-md:from-background max-md:from-40% max-md:to-transparent max-md:px-3 max-md:pt-6 max-md:pb-[max(12px,env(safe-area-inset-bottom))] md:order-none"
        >
          <UploadComposer maxMb={env.MAX_UPLOAD_MB} />
        </div>
        <ul className="ont-stagger grid gap-3 sm:grid-cols-2 max-md:order-first max-md:mt-auto max-md:gap-1">
          {SUGGESTIONS.map(({ key, icon: Icon, href }) => (
            <li key={key}>
              <Link
                href={href}
                className="group ont-card ont-lift flex items-start gap-4 rounded-2xl p-4 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none max-md:items-center max-md:border-0 max-md:bg-transparent max-md:px-1 max-md:py-2 max-md:shadow-none"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted transition-colors duration-300 group-hover:bg-foreground group-hover:text-background max-md:size-6 max-md:bg-transparent">
                  <Icon
                    className="size-5 transition-transform duration-300 group-hover:scale-110"
                    aria-hidden
                  />
                </span>
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="font-medium">{t(`suggestions.${key}.title`)}</span>
                  <span className="block text-sm text-muted-foreground">
                    {t(`suggestions.${key}.description`)}
                  </span>
                </span>
                <ArrowUpRight
                  className="size-4 shrink-0 -translate-x-1 translate-y-1 text-muted-foreground opacity-0 transition-all duration-300 group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100 max-md:hidden"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  // Recordings arrive on their own (Plaud): the home page is the organised list.
  const more = new URLSearchParams(
    Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])),
  );
  more.set("n", String(limit + PAGE));
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-2 pb-16 sm:pt-10">
      <AutoRefresh active={processing} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="text-3xl font-semibold tracking-tight max-md:text-2xl">{t("title")}</h1>
          <PlaudStatus
            status={(plaud?.status as "active" | "reauth" | "error" | undefined) ?? null}
            lastSyncAt={plaud?.lastSyncAt?.toISOString() ?? null}
          />
        </div>
        <UploadComposer maxMb={env.MAX_UPLOAD_MB} variant="button" />
      </div>

      <RecordingFilters />

      {recordings.length === 0 ? (
        <div className="ont-card rounded-2xl p-8 text-center text-sm text-muted-foreground">
          {filtered ? t("emptyFiltered") : t("emptyPlaud")}
        </div>
      ) : (
        <RecordingGroups recordings={recordings} timeZone={tz} locale={lc} />
      )}

      {hasMore && (
        <Link
          href={`/?${more.toString()}`}
          scroll={false}
          className="ont-press mx-auto rounded-full border bg-card px-5 py-2 text-sm hover:bg-muted"
        >
          {t("loadMore")}
        </Link>
      )}
    </div>
  );
}

import { loadWebEnv } from "@opennotetaker/config";
import { ArrowUpRight, CalendarClock, FileAudio, Radio, Sparkles } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { AutoRefresh } from "@/components/recordings/auto-refresh";
import { RecordingList } from "@/components/recordings/recording-list";
import { UploadComposer } from "@/components/upload/upload-composer";
import { dayPart, firstName } from "@/lib/greeting";
import { ACTIVE_STATUSES, listRecordings } from "@/lib/server/recordings";

const SUGGESTIONS = [
  { key: "upload", icon: FileAudio, href: "#upload" },
  { key: "plaud", icon: Radio, href: "/settings?tab=sources" },
  { key: "ask", icon: Sparkles, href: "/chat" },
  { key: "deadlines", icon: CalendarClock, href: "/tasks" },
] as const;

export default async function HomePage() {
  const session = await auth();
  const env = loadWebEnv();
  const t = await getTranslations("home");
  const name = firstName(session?.user?.name);
  const part = dayPart(new Date(), env.DEFAULT_TIMEZONE);
  const recordings = session?.user?.id ? await listRecordings(session.user.id, 30) : [];
  const processing = recordings.some((r) => ACTIVE_STATUSES.includes(r.status));

  return (
    <div
      className={
        recordings.length === 0
          ? "mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-8 px-4 pb-16 max-md:justify-end max-md:gap-4 max-md:pb-28"
          : "mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 pt-2 pb-16 max-md:pb-32 sm:pt-12"
      }
    >
      <AutoRefresh active={processing} />
      <div className={recordings.length === 0 ? "space-y-2 max-md:hidden" : "space-y-2"}>
        <h1 className="text-3xl font-semibold tracking-tight max-md:text-2xl">
          {name ? t(`greeting.${part}`, { name }) : t(`greetingNoName.${part}`)}
        </h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>

      {/* Mobile: anchored to the bottom like a chat input, above the home indicator. */}
      <div
        id="upload"
        className="scroll-mt-24 max-md:fixed max-md:inset-x-0 max-md:bottom-[calc(0px-var(--ios-gap,0px))] max-md:z-20 max-md:bg-linear-to-t max-md:from-background max-md:from-40% max-md:to-transparent max-md:px-3 max-md:pt-6 max-md:pb-[max(12px,env(safe-area-inset-bottom))] md:order-none"
      >
        <UploadComposer maxMb={env.MAX_UPLOAD_MB} />
      </div>

      {recordings.length > 0 ? (
        <section className="min-w-0 space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">{t("recent")}</h2>
          <RecordingList recordings={recordings} timeZone={env.DEFAULT_TIMEZONE} />
        </section>
      ) : (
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
      )}
    </div>
  );
}

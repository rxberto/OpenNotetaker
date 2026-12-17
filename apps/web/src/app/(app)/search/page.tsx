import { loadWebEnv } from "@opennotetaker/config";
import { highlight } from "@opennotetaker/prompts";
import { speakerWord } from "@opennotetaker/report";
import { FileAudio, Search } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { formatClock, formatDay } from "@/lib/format";
import { getIntlLocale } from "@/lib/server/locale";
import { searchRecordings } from "@/lib/server/search";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

function Highlighted({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlight(text, query).map((p, i) =>
        p.hit ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static runs of one string
          <mark key={i} className="rounded bg-amber-400/30 px-0.5 text-foreground">
            {p.text}
          </mark>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static runs of one string
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const t = await getTranslations("search");
  const q = ((await searchParams).q ?? "").trim().slice(0, 200);
  const results = q ? await searchRecordings(userId, q, speakerWord(await getLocale())) : [];
  const tz = loadWebEnv().DEFAULT_TIMEZONE;
  const lc = await getIntlLocale();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pt-2 pb-16 sm:pt-12">
      <h1 className="text-3xl font-semibold tracking-tight max-md:text-2xl">{t("title")}</h1>
      <form action="/search">
        <label className="flex h-12 items-center gap-3 ont-card rounded-2xl px-4 shadow-sm focus-within:border-foreground/25">
          <Search className="size-5 text-muted-foreground" />
          <input
            name="q"
            defaultValue={q}
            // biome-ignore lint/a11y/noAutofocus: this page exists to type a search
            autoFocus
            placeholder={t("placeholder")}
            aria-label={t("placeholder")}
            maxLength={200}
            className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
          />
          <kbd className="hidden rounded border px-1.5 py-0.5 text-[11px] text-muted-foreground sm:block">
            ⌘K
          </kbd>
        </label>
      </form>

      {!q ? (
        <p className="text-sm text-muted-foreground">{t("hint")}</p>
      ) : results.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noResults", { q })}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{t("count", { count: results.length })}</p>
          <ul className="ont-stagger space-y-3">
            {results.map((r) => (
              <li key={r.recordingId} className="ont-card ont-lift rounded-2xl p-4">
                <Link
                  href={`/recordings/${r.recordingId}`}
                  className="group flex items-start gap-3"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
                    <FileAudio className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium group-hover:underline">
                      <Highlighted text={r.title} query={q} />
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {formatDay(r.recordedAt, tz, lc)}
                    </span>
                    {r.hits.length === 0 && r.tldr && (
                      <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">
                        <Highlighted text={r.tldr} query={q} />
                      </span>
                    )}
                  </span>
                </Link>
                {r.hits.length > 0 && (
                  <ul className="mt-3 space-y-1 border-t pt-3">
                    {r.hits.map((h) => (
                      <li key={h.start}>
                        <Link
                          href={`/recordings/${r.recordingId}?t=${Math.floor(h.start)}`}
                          className="flex gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-muted"
                        >
                          <span className="shrink-0 pt-px text-xs tabular-nums text-muted-foreground">
                            {formatClock(h.start)}
                          </span>
                          <span className="line-clamp-2">
                            <Highlighted text={h.text} query={q} />
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

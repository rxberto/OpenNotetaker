import { loadWebEnv } from "@opennotetaker/config";
import { CalendarClock, FileAudio, Mic, Plus, Radio, Sparkles } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { Badge } from "@/components/ui/badge";
import { dayPart, firstName } from "@/lib/greeting";

const SUGGESTIONS = [
  { key: "upload", icon: FileAudio },
  { key: "plaud", icon: Radio },
  { key: "ask", icon: Sparkles },
  { key: "deadlines", icon: CalendarClock },
] as const;

export default async function HomePage() {
  const session = await auth();
  const t = await getTranslations("home");
  const name = firstName(session?.user?.name);
  const part = dayPart(new Date(), loadWebEnv().DEFAULT_TIMEZONE);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-8 px-4 pb-16">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          {name ? t(`greeting.${part}`, { name }) : t(`greetingNoName.${part}`)}
        </h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>

      {/* Composer: upload lands in phase 1. Styled like a chat input on purpose. */}
      <div
        aria-disabled
        className="flex items-center gap-3 rounded-full border bg-card px-4 py-3 text-muted-foreground shadow-sm"
      >
        <Plus className="size-5" aria-hidden />
        <span className="flex-1 truncate">{t("composer")}</span>
        <Badge variant="outline">{t("soon")}</Badge>
        <Mic className="size-5" aria-hidden />
      </div>

      <ul className="grid gap-3 sm:grid-cols-2">
        {SUGGESTIONS.map(({ key, icon: Icon }) => (
          <li
            key={key}
            className="flex items-start gap-4 rounded-2xl border bg-card/60 p-4 transition-colors hover:bg-card"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="min-w-0 space-y-0.5">
              <span className="block font-medium">{t(`suggestions.${key}.title`)}</span>
              <span className="block text-sm text-muted-foreground">
                {t(`suggestions.${key}.description`)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

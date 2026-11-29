import { loadWebEnv } from "@opennotetaker/config";
import { monthSpendEur, schema } from "@opennotetaker/db";
import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import type { ChatMessage } from "@/components/chat/use-chat-stream";
import { getDb } from "@/lib/db";
import { formatDay, formatEur } from "@/lib/format";
import { dayPart, firstName } from "@/lib/greeting";
import { isAdmin } from "@/lib/server/admin";
import { getIntlLocale } from "@/lib/server/locale";
import { listGlobalChats, listRecordings } from "@/lib/server/recordings";
import { GlobalChat } from "./global-chat";

/** "hace 6 h", "ayer"… computed on the server (no hydration mismatch). */
function relative(date: Date, now: Date, locale: string): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const s = Math.round((date.getTime() - now.getTime()) / 1000);
  const abs = Math.abs(s);
  if (abs < 60) return rtf.format(0, "minute");
  if (abs < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(s / 3600), "hour");
  if (abs < 7 * 86_400) return rtf.format(Math.round(s / 86_400), "day");
  return rtf.format(Math.round(s / (7 * 86_400)), "week");
}

export async function ChatPage({
  userId,
  chatId,
  title,
  initial,
  scope,
}: {
  userId: string;
  chatId: string | null;
  title: string | null;
  initial: ChatMessage[];
  scope: string[];
}) {
  const env = loadWebEnv();
  const tz = env.DEFAULT_TIMEZONE;
  const lc = await getIntlLocale();
  const now = new Date();
  const [history, recordings, admin, session, t, home] = await Promise.all([
    listGlobalChats(userId, 100),
    listRecordings(userId, 100),
    isAdmin(userId),
    auth(),
    getTranslations("chat"),
    getTranslations("home"),
  ]);

  let spend: string | null = null;
  if (admin) {
    const db = getDb();
    const [spent, settings] = await Promise.all([
      monthSpendEur(db, now),
      db.query.aiSettings.findFirst({ where: eq(schema.aiSettings.id, 1) }),
    ]);
    const cap = settings?.monthlyBudgetEur;
    spend =
      cap != null
        ? t("spendOf", { spent: formatEur(spent, lc), cap: formatEur(cap, lc) })
        : t("spend", { spent: formatEur(spent, lc) });
  }
  const name = firstName(session?.user?.name);
  const part = dayPart(now, tz);

  return (
    <GlobalChat
      key={chatId ?? "new"}
      chatId={chatId}
      title={title}
      initial={initial}
      initialScope={scope}
      recordings={recordings
        .filter((r) => r.status === "done")
        .map((r) => ({
          id: r.id,
          title: r.title ?? t("untitled"),
          date: formatDay(r.recordedAt, tz, lc),
        }))}
      history={history.map((c) => ({
        id: c.id,
        title: c.title ?? t("untitled"),
        when: relative(c.createdAt, now, lc),
      }))}
      spend={spend}
      greeting={name ? home(`greeting.${part}`, { name }) : t("hero")}
    />
  );
}

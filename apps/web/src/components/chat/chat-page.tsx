import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ChatMessage } from "@/components/recording/chat-panel";
import { formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";
import { GlobalChat } from "./global-chat";

export async function ChatPage({
  chatId,
  initial,
  history,
  timeZone,
}: {
  chatId: string | null;
  initial: ChatMessage[];
  history: { id: string; title: string | null; createdAt: Date }[];
  timeZone: string;
}) {
  const t = await getTranslations("chat");
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 pt-2 pb-16 sm:pt-8 lg:grid-cols-[1fr_260px]">
      <div className="min-w-0 space-y-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("heading")}</h1>
          <p className="text-sm text-muted-foreground">{t("subheading")}</p>
        </div>
        <GlobalChat chatId={chatId} initial={initial} />
      </div>
      <aside className="space-y-2 lg:pt-16">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-muted-foreground">{t("history")}</h2>
          <Link href="/chat" className="text-xs text-muted-foreground hover:text-foreground">
            {t("new")}
          </Link>
        </div>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noHistory")}</p>
        ) : (
          <ul className="space-y-0.5">
            {history.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/chat/${c.id}`}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted",
                    c.id === chatId && "bg-muted",
                  )}
                >
                  <MessagesSquare className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{c.title ?? t("untitled")}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatDay(c.createdAt, timeZone)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

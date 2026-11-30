"use client";

import { MessageSquareQuote, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { type ChatMessage, ChatPanel } from "./chat-panel";

export type TabKey =
  | "summary"
  | "report"
  | "insights"
  | "tasks"
  | "infographic"
  | "transcript"
  | "analytics"
  | "chat";

/**
 * Tabs of a recording + the "Ask about this" bubble: select any text in the summary or the
 * transcript and ask the assistant about that exact fragment.
 */
export function RecordingWorkspace({
  recordingId,
  tabs,
  taskCount,
  chat,
  initialTab = "summary",
}: {
  recordingId: string;
  initialTab?: TabKey;
  /** Only the tabs given are shown (a shared view may hide some). */
  tabs: Partial<Record<Exclude<TabKey, "chat">, ReactNode>>;
  taskCount: number;
  /** Omitted on shared (read-only) views: no "Ask" tab, no "ask about this" bubble. */
  chat?: ChatMessage[];
}) {
  const t = useTranslations("recording");
  const first = (Object.keys(tabs)[0] as TabKey | undefined) ?? "summary";
  const [tab, setTab] = useState<TabKey>(
    initialTab in tabs || (initialTab === "chat" && chat) ? initialTab : first,
  );
  const [quote, setQuote] = useState<string | null>(null);
  const [bubble, setBubble] = useState<{ x: number; y: number; text: string } | null>(null);
  const area = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chat) return;
    const onSelection = () => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? "";
      if (!sel || sel.rangeCount === 0 || text.length < 3 || text.length > 1500)
        return setBubble(null);
      const range = sel.getRangeAt(0);
      if (!area.current?.contains(range.commonAncestorContainer)) return setBubble(null);
      const rect = range.getBoundingClientRect();
      setBubble({ x: rect.left + rect.width / 2, y: rect.top, text });
    };
    document.addEventListener("selectionchange", onSelection);
    return () => document.removeEventListener("selectionchange", onSelection);
  }, [chat]);

  const ask = () => {
    if (!bubble) return;
    setQuote(bubble.text);
    setBubble(null);
    window.getSelection()?.removeAllRanges();
    setTab("chat");
  };

  const trigger = (key: TabKey, label: ReactNode) =>
    key === "chat" ? (
      chat && <TabsTrigger value={key}>{label}</TabsTrigger>
    ) : key in tabs ? (
      <TabsTrigger value={key}>{label}</TabsTrigger>
    ) : null;

  return (
    <>
      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} className="gap-5">
        <TabsList className="w-full max-w-full touch-pan-x justify-start overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] max-md:py-1 max-md:group-data-horizontal/tabs:h-auto sm:w-auto [&::-webkit-scrollbar]:hidden">
          {trigger("summary", t("tabs.summary"))}
          {trigger("report", t("tabs.report"))}
          {trigger(
            "insights",
            <>
              <Sparkles className="size-3.5" />
              {t("tabs.insights")}
            </>,
          )}
          {trigger(
            "tasks",
            <>
              {t("tabs.tasks")}
              {taskCount > 0 && (
                <span className="ml-1 rounded-full bg-foreground/10 px-1.5 text-xs">
                  {taskCount}
                </span>
              )}
            </>,
          )}
          {trigger("chat", t("tabs.chat"))}
          {trigger("infographic", t("tabs.infographic"))}
          {trigger("transcript", t("tabs.transcript"))}
          {trigger("analytics", t("tabs.analytics"))}
        </TabsList>
        <div ref={area}>
          {(Object.keys(tabs) as Exclude<TabKey, "chat">[]).map((k) => (
            <TabsContent key={k} value={k}>
              {tabs[k]}
            </TabsContent>
          ))}
        </div>
        {chat && (
          <TabsContent value="chat">
            <ChatPanel
              endpoint={`/api/recordings/${recordingId}/chat`}
              initial={chat}
              quote={quote}
              onClearQuote={() => setQuote(null)}
              onClear={async () => {
                await fetch(`/api/recordings/${recordingId}/chat`, { method: "DELETE" });
              }}
            />
          </TabsContent>
        )}
      </Tabs>

      {bubble && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={ask}
          style={{ left: bubble.x, top: Math.max(8, bubble.y - 44) }}
          className="fixed z-50 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-sm font-medium text-background shadow-lg"
        >
          <MessageSquareQuote className="size-4" /> {t("chat.askAbout")}
        </button>
      )}
    </>
  );
}

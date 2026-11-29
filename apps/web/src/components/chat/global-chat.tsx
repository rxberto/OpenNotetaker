"use client";

import { parseUserMessage } from "@opennotetaker/prompts";
import {
  CalendarClock,
  Check,
  Copy,
  FileQuestion,
  Handshake,
  Loader2,
  SquarePen,
  Wallet,
  Waves,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { RichAnswer } from "@/components/recording/rich-answer";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ChatComposer } from "./chat-composer";
import { type HistoryItem, HistorySheet } from "./history-sheet";
import { ScopePicker, type ScopeRecording } from "./scope-picker";
import { type ChatMessage, useChatStream } from "./use-chat-stream";

const CARD_ICONS = [CalendarClock, Handshake, FileQuestion, Waves] as const;

function CopyButton({ text }: { text: string }) {
  const t = useTranslations("chat");
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={t("copy")}
      title={t("copy")}
      onClick={async () => {
        await navigator.clipboard.writeText(
          text.replace(/\[R\d{1,2}(?:[ ,·]+[\d:]+)?\]/g, "").replace(/\*\*/g, ""),
        );
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
    </button>
  );
}

/**
 * The global chat, ChatGPT-style: centred empty state with a big composer and suggestion cards,
 * then a single reading column with the composer docked at the bottom. The scope picker limits
 * the question to some recordings; the history lives in a drawer.
 */
export function GlobalChat({
  chatId: initialId,
  title,
  initial,
  initialScope,
  recordings,
  history,
  spend,
  greeting,
}: {
  chatId: string | null;
  title: string | null;
  initial: ChatMessage[];
  initialScope: string[];
  recordings: ScopeRecording[];
  history: HistoryItem[];
  /** "Este mes: 4,42 € de 8,00 €" (admins) or null. */
  spend: string | null;
  greeting: string;
}) {
  const t = useTranslations("chat");
  const router = useRouter();
  const [chatId, setChatId] = useState(initialId);
  const [scope, setScope] = useState<string[]>(initialScope);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const { messages, busy, send } = useChatStream({
    endpoint: "/api/chat",
    initial,
    ns: "chat",
    onResponse: (res) => {
      const id = res.headers.get("x-chat-id");
      if (id && id !== chatId) {
        setChatId(id);
        window.history.replaceState(null, "", `/chat/${id}`);
      }
    },
    onDone: () => router.refresh(), // after the answer is stored: refresh title + history
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: follow the stream
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const submit = (text = input) => {
    const question = text.trim();
    if (!question || busy) return;
    setInput("");
    void send(question, { chatId, message: question, recordingIds: scope });
  };

  const picker = (
    <ScopePicker
      recordings={recordings}
      value={scope}
      onChange={setScope}
      up={messages.length > 0}
    />
  );
  const cards = t.raw("cards") as { title: string; hint: string }[];
  const empty = messages.length === 0;

  return (
    // Desktop: the header shares the top bar's row (sidebar toggle on the left). Mobile: below the
    // floating round buttons.
    <div className="-mt-[calc(env(safe-area-inset-top)+68px)] flex h-[calc(100dvh+var(--ios-gap,0px))] flex-col pt-[calc(env(safe-area-inset-top)+10px)] md:-mt-14 md:pt-0">
      <header className="pointer-events-none relative z-40 flex h-11 shrink-0 items-center gap-2 px-16 md:h-14 md:px-4 [&>*]:pointer-events-auto">
        {/* The header covers the top bar's row on desktop, so it carries its own sidebar toggle. */}
        <SidebarTrigger className="-ml-1 hidden text-muted-foreground md:inline-flex" />
        <h1 className="min-w-0 flex-1 truncate font-medium max-md:text-center max-md:[body[data-mini-player]_&]:invisible">
          {empty ? t("title") : (title ?? t("title"))}
        </h1>
        {spend && (
          <span className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs text-muted-foreground max-sm:hidden">
            <Wallet className="size-3.5" /> {spend}
          </span>
        )}
        <HistorySheet items={history} activeId={chatId} />
        <Link
          href="/chat"
          aria-label={t("clear")}
          title={t("clear")}
          className="hidden size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:flex"
        >
          <SquarePen className="size-4" />
        </Link>
      </header>

      {empty ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-16">
          <div className="w-full max-w-3xl space-y-8">
            <div className="space-y-3 text-center">
              <span className="mx-auto flex size-14 items-center justify-center ont-card rounded-2xl shadow-sm">
                <Waves className="size-6" />
              </span>
              <h2 className="text-3xl font-semibold tracking-tight max-md:text-2xl">{greeting}</h2>
              <p className="mx-auto max-w-xl text-muted-foreground">{t("subheading")}</p>
            </div>
            <ChatComposer
              hero
              value={input}
              onChange={setInput}
              onSubmit={() => submit()}
              busy={busy}
              placeholder={t("placeholder")}
              sendLabel={t("send")}
              tools={picker}
            />
            <ul className="ont-stagger grid gap-3 sm:grid-cols-2">
              {cards.map((c, i) => {
                const Icon = CARD_ICONS[i % CARD_ICONS.length] ?? Waves;
                return (
                  <li key={c.title}>
                    <button
                      type="button"
                      onClick={() => submit(c.title)}
                      className="group ont-card ont-lift flex w-full items-center gap-3 rounded-2xl p-3.5 text-left"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted transition-colors duration-300 group-hover:bg-foreground group-hover:text-background">
                        <Icon className="size-4.5 transition-transform duration-300 group-hover:scale-110" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{c.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {c.hint}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4">
            <div className="mx-auto w-full max-w-3xl space-y-8 py-6">
              {messages.map((m) => {
                if (m.role === "user") {
                  const { question } = parseUserMessage(m.content);
                  return (
                    <div key={m.id} className="flex justify-end">
                      <p className="max-w-[80%] rounded-3xl bg-foreground/[0.08] px-4 py-2.5 text-[15px] whitespace-pre-wrap">
                        {question}
                      </p>
                    </div>
                  );
                }
                return (
                  <div key={m.id} className="group space-y-1.5">
                    {m.content ? (
                      <>
                        <RichAnswer text={m.content} sources={m.sources} />
                        <div className="flex gap-1 opacity-60 transition-opacity group-hover:opacity-100">
                          <CopyButton text={m.content} />
                        </div>
                      </>
                    ) : (
                      <span className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" /> {t("thinking")}
                      </span>
                    )}
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>
          </div>
          <div className="shrink-0 px-4 pb-4">
            <div className="mx-auto w-full max-w-3xl space-y-2">
              <ChatComposer
                value={input}
                onChange={setInput}
                onSubmit={() => submit()}
                busy={busy}
                placeholder={t("placeholder")}
                sendLabel={t("send")}
                tools={picker}
              />
              <p className="text-center text-[11px] text-muted-foreground">{t("disclaimer")}</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

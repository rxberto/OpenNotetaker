"use client";

import { parseUserMessage } from "@opennotetaker/prompts";
import { ArrowUp, Loader2, Quote, RotateCcw, Sparkles, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { type AnswerSource, RichAnswer } from "./rich-answer";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  sources?: AnswerSource[];
};

/** Decodes the X-Sources header (base64url JSON) sent by the global chat. */
function readSources(res: Response): AnswerSource[] | undefined {
  const raw = res.headers.get("x-sources");
  if (!raw) return undefined;
  try {
    const bytes = Uint8Array.from(atob(raw.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0),
    );
    return JSON.parse(new TextDecoder().decode(bytes)) as AnswerSource[];
  } catch {
    return undefined;
  }
}

/**
 * ChatGPT-style thread. Used for one recording (`/api/recordings/:id/chat`, quotes from
 * "Ask about this") and for the global chat across recordings (`/api/chat`, cited sources).
 */
export function ChatPanel({
  endpoint,
  ns = "recording.chat",
  initial,
  quote = null,
  onClearQuote = () => {},
  extraBody,
  onResponse,
  onDone,
  onClear,
  className,
}: {
  endpoint: string;
  /** i18n namespace with title, empty, suggestions, placeholder… */
  ns?: "recording.chat" | "chat";
  initial: ChatMessage[];
  quote?: string | null;
  onClearQuote?: () => void;
  extraBody?: Record<string, unknown>;
  onResponse?: (res: Response) => void;
  /** Called once the whole answer has streamed (and is stored). */
  onDone?: () => void;
  /** "New conversation". Omit to hide the button. */
  onClear?: () => Promise<void> | void;
  className?: string;
}) {
  const t = useTranslations(ns);
  const [messages, setMessages] = useState<ChatMessage[]>(
    initial.filter((m) => m.role !== "system"),
  );
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (quote) inputRef.current?.focus();
  }, [quote]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when messages change
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const content = quote
      ? `Sobre este fragmento de la grabación:\n«${quote}»\n\n${question}`
      : question;
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content };
    const assistantId = `a-${Date.now()}`;
    setMessages((m) => [...m, userMsg, { id: assistantId, role: "assistant", content: "" }]);
    setInput("");
    const sentQuote = quote;
    onClearQuote();
    setBusy(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...extraBody, message: question, quote: sentQuote }),
      });
      if (!res.ok || !res.body) {
        const { error } = (await res.json().catch(() => ({}))) as { error?: string };
        setMessages((m) => m.filter((x) => x.id !== assistantId && x.id !== userMsg.id));
        toast.error(t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.error"));
        return;
      }
      onResponse?.(res);
      const sources = readSources(res);
      if (sources) setMessages((m) => m.map((x) => (x.id === assistantId ? { ...x, sources } : x)));
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setMessages((m) =>
          m.map((x) => (x.id === assistantId ? { ...x, content: x.content + chunk } : x)),
        );
      }
      onDone?.();
    } catch {
      toast.error(t("errors.error"));
    } finally {
      setBusy(false);
    }
  }

  const suggestions = t.raw("suggestions") as string[];

  return (
    <div className={cn("flex min-h-[60vh] flex-col rounded-2xl border bg-card", className)}>
      <div className="flex items-center justify-between gap-2 border-b px-5 py-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Sparkles className="size-4" /> {t("title")}
        </p>
        {onClear && messages.length > 0 && (
          <button
            type="button"
            onClick={async () => {
              await onClear();
              setMessages([]);
            }}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3" /> {t("clear")}
          </button>
        )}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {messages.length === 0 ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void send(s)}
                  className="rounded-full border px-3 py-1.5 text-sm hover:bg-muted"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => {
            if (m.role === "user") {
              const { quote: q, question } = parseUserMessage(m.content);
              return (
                <div key={m.id} className="ml-auto flex max-w-[85%] flex-col items-end gap-1.5">
                  {q && (
                    <p className="flex gap-1.5 rounded-xl border-l-2 border-foreground/30 bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                      <Quote className="mt-0.5 size-3 shrink-0" />
                      <span className="line-clamp-3">{q}</span>
                    </p>
                  )}
                  <p className="rounded-3xl bg-foreground/[0.08] px-4 py-2.5 text-[15px]">
                    {question}
                  </p>
                </div>
              );
            }
            return (
              <div key={m.id} className="max-w-[92%]">
                {m.content ? (
                  <RichAnswer text={m.content} sources={m.sources} />
                ) : (
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                )}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form
        className="space-y-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        {quote && (
          <div className="flex items-start gap-2 rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">
            <Quote className="mt-0.5 size-3 shrink-0" />
            <span className="line-clamp-2 flex-1">{quote}</span>
            <button type="button" onClick={onClearQuote} aria-label={t("removeQuote")}>
              <X className="size-3.5" />
            </button>
          </div>
        )}
        <div className="flex items-end gap-2 rounded-3xl border bg-background py-1.5 pr-1.5 pl-4">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            placeholder={quote ? t("placeholderQuote") : t("placeholder")}
            maxLength={4000}
            className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-2 text-[15px] outline-none placeholder:text-muted-foreground"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label={t("send")}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background disabled:opacity-40"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
          </button>
        </div>
        <p className="text-center text-[11px] text-muted-foreground">{t("disclaimer")}</p>
      </form>
    </div>
  );
}

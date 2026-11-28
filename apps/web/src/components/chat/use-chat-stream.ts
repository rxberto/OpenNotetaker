"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import type { AnswerSource } from "@/components/recording/rich-answer";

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
 * Sends a question and streams the answer into the message list. Shared by the recording chat
 * and the global chat; errors become a toast and the optimistic messages are rolled back.
 */
export function useChatStream({
  endpoint,
  initial,
  ns,
  onResponse,
  onDone,
}: {
  endpoint: string;
  initial: ChatMessage[];
  ns: "recording.chat" | "chat";
  onResponse?: (res: Response) => void;
  onDone?: () => void;
}) {
  const t = useTranslations(ns);
  const [messages, setMessages] = useState<ChatMessage[]>(
    initial.filter((m) => m.role !== "system"),
  );
  const [busy, setBusy] = useState(false);

  async function send(display: string, body: Record<string, unknown>) {
    if (busy) return;
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: display };
    const assistantId = `a-${Date.now()}`;
    setMessages((m) => [...m, userMsg, { id: assistantId, role: "assistant", content: "" }]);
    setBusy(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok || !res.body) {
        const { error } = (await res.json().catch(() => ({}))) as { error?: string };
        setMessages((m) => m.filter((x) => x.id !== assistantId && x.id !== userMsg.id));
        toast.error(t.has(`errors.${error}`) ? t(`errors.${error}`) : t("errors.error"));
        return;
      }
      onResponse?.(res);
      const sources = readSources(res);
      if (sources) {
        setMessages((m) => m.map((x) => (x.id === assistantId ? { ...x, sources } : x)));
      }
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

  return { messages, setMessages, busy, send };
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { type ChatMessage, ChatPanel } from "@/components/recording/chat-panel";

/** Global chat thread: remembers its conversation id and keeps the URL in sync (/chat/:id). */
export function GlobalChat({
  chatId: initialId,
  initial,
}: {
  chatId: string | null;
  initial: ChatMessage[];
}) {
  const [chatId, setChatId] = useState(initialId);
  const router = useRouter();
  return (
    <ChatPanel
      key={initialId ?? "new"}
      ns="chat"
      endpoint="/api/chat"
      initial={initial}
      extraBody={{ chatId }}
      className="min-h-[calc(100dvh-14rem)]"
      onResponse={(res) => {
        const id = res.headers.get("x-chat-id");
        if (id && id !== chatId) {
          setChatId(id);
          window.history.replaceState(null, "", `/chat/${id}`);
        }
      }}
      // After the answer is complete (never mid-stream): show the conversation in the list.
      onDone={() => router.refresh()}
      onClear={() => {
        setChatId(null);
        window.history.replaceState(null, "", "/chat");
      }}
    />
  );
}

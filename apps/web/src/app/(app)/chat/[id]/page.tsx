import { notFound, redirect } from "next/navigation";
import { ChatPage } from "@/components/chat/chat-page";
import { getGlobalChat } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export default async function ChatThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const thread = await getGlobalChat(userId, id);
  if (!thread) notFound();
  return (
    <ChatPage
      userId={userId}
      chatId={thread.chat.id}
      title={thread.chat.title}
      scope={thread.chat.scope ?? []}
      initial={thread.messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        sources: m.citations ?? undefined,
      }))}
    />
  );
}

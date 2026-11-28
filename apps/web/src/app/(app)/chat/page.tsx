import { loadWebEnv } from "@opennotetaker/config";
import { redirect } from "next/navigation";
import { ChatPage } from "@/components/chat/chat-page";
import { listGlobalChats } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export default async function NewChatPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const history = await listGlobalChats(userId);
  return (
    <ChatPage
      chatId={null}
      initial={[]}
      history={history}
      timeZone={loadWebEnv().DEFAULT_TIMEZONE}
    />
  );
}

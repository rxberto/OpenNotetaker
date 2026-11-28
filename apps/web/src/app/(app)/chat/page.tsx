import { redirect } from "next/navigation";
import { ChatPage } from "@/components/chat/chat-page";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** New conversation. `?recording=<id>` preselects one recording in the scope picker. */
export default async function NewChatPage({
  searchParams,
}: {
  searchParams: Promise<{ recording?: string }>;
}) {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const { recording } = await searchParams;
  const scope = recording && /^[0-9a-f-]{36}$/i.test(recording) ? [recording] : [];
  return <ChatPage userId={userId} chatId={null} title={null} initial={[]} scope={scope} />;
}

import { loadWebEnv } from "@opennotetaker/config";
import { speakerWord } from "@opennotetaker/report";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { TaskBoard } from "@/components/tasks/task-board";
import { listAllTasks } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const t = await getTranslations("tasks");
  const tasks = await listAllTasks(userId, speakerWord(await getLocale()));
  const open = tasks.filter((x) => x.status === "open").length;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pt-2 pb-16 sm:pt-12">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight max-md:text-2xl">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle", { open })}</p>
      </div>
      <TaskBoard
        tasks={tasks.map(({ createdAt: _c, ...x }) => x)}
        timeZone={loadWebEnv().DEFAULT_TIMEZONE}
        now={new Date().toISOString()}
      />
    </div>
  );
}

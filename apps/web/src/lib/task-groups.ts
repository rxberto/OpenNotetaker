import { daysUntil } from "./format";

export type TaskGroup = "overdue" | "today" | "week" | "later" | "noDate" | "done";
export const TASK_GROUPS: TaskGroup[] = ["overdue", "today", "week", "later", "noDate", "done"];

/** Which section a task belongs to, by its due date in the user's time zone. */
export function taskGroup(
  task: { status: "open" | "done"; dueDate: string | null },
  now: Date,
  timeZone: string,
): TaskGroup {
  if (task.status === "done") return "done";
  if (!task.dueDate) return "noDate";
  const days = daysUntil(task.dueDate, now, timeZone);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= 7) return "week";
  return "later";
}

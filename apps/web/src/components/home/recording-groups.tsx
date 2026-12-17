import { useTranslations } from "next-intl";
import { RecordingList } from "@/components/recordings/recording-list";
import { groupKey } from "@/lib/date-ranges";
import type { RecordingSummary } from "@/lib/server/recordings";
import { isAwaiting, isProcessing } from "@/lib/server/recordings";

/**
 * The list split into sections: Processing, To generate, Pinned, Today, Yesterday, This week,
 * months.
 */
export function RecordingGroups({
  recordings,
  timeZone,
  locale,
}: {
  recordings: RecordingSummary[];
  timeZone: string;
  locale: string;
}) {
  const t = useTranslations("home.groups");
  const now = new Date();
  const sections = new Map<string, RecordingSummary[]>();
  const push = (key: string, r: RecordingSummary) =>
    sections.set(key, [...(sections.get(key) ?? []), r]);
  for (const r of recordings) {
    if (isProcessing(r)) push("processing", r);
    else if (isAwaiting(r)) push("awaiting", r);
    else if (r.pinned) push("pinned", r);
    else push(groupKey(r.recordedAt, now, timeZone), r);
  }
  const label = (key: string) => {
    if (!key.startsWith("month:")) return t(key as "processing");
    const [y, m] = key.slice(6).split("-").map(Number);
    const text = new Intl.DateTimeFormat(locale, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(y as number, (m as number) - 1, 15)));
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  return (
    <div className="space-y-7">
      {[...sections.entries()].map(([key, list]) => (
        <section key={key} className="min-w-0 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            {label(key)}
            <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{list.length}</span>
          </h2>
          <RecordingList recordings={list} timeZone={timeZone} />
        </section>
      ))}
    </div>
  );
}

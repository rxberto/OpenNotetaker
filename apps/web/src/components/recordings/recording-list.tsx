import { Clock3, ListChecks, Share2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { plainText } from "@/lib/emphasis";
import { formatDateTime, formatDuration } from "@/lib/format";
import { isAwaiting, type RecordingSummary } from "@/lib/server/recordings";
import { useIntlLocale } from "@/lib/use-intl-locale";
import { StatusBadge } from "./status-badge";

export function RecordingList({
  recordings,
  timeZone,
}: {
  recordings: RecordingSummary[];
  timeZone: string;
}) {
  const t = useTranslations();
  const lc = useIntlLocale();
  return (
    <ul className="ont-stagger grid grid-cols-[minmax(0,1fr)] gap-3">
      {recordings.map((r) => (
        <li key={r.id} className="min-w-0">
          <Link
            href={`/recordings/${r.id}`}
            className="group ont-card ont-lift block rounded-2xl p-4 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="line-clamp-2 font-medium break-words">
                  {r.title ?? t("recording.untitled")}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  {r.meetingType && <span>{t(`meetingType.${r.meetingType}`)}</span>}
                  <span>{formatDateTime(r.recordedAt, timeZone, lc)}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock3 className="size-3" aria-hidden />
                    {formatDuration(r.durationS)}
                  </span>
                  {r.openTasks > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <ListChecks className="size-3" aria-hidden />
                      {t("recording.openTasks", { count: r.openTasks })}
                    </span>
                  )}
                  {r.shared && (
                    <span className="inline-flex items-center gap-1">
                      <Share2 className="size-3" aria-hidden />
                      {t("recording.share.badge")}
                    </span>
                  )}
                </p>
              </div>
              {r.status !== "done" && (
                <StatusBadge status={isAwaiting(r) ? "awaiting" : r.status} />
              )}
            </div>
            {r.tldr && (
              <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{plainText(r.tldr)}</p>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

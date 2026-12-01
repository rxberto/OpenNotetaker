"use client";

import type { FollowUpMeeting } from "@opennotetaker/prompts";
import { CalendarClock } from "lucide-react";
import { useTranslations } from "next-intl";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { meetingUid } from "@/lib/calendar";
import { formatIsoDate } from "@/lib/format";
import { useIntlLocale } from "@/lib/use-intl-locale";
import { Timestamp } from "./player";

/**
 * Follow-up meetings agreed in the conversation ("nos vemos el lunes a las 11"). Only proposed:
 * nothing reaches a calendar until the user confirms it in the dialog.
 */
export function NextMeetings({
  recordingId,
  title,
  meetings,
}: {
  recordingId: string;
  title: string;
  meetings: FollowUpMeeting[];
}) {
  const t = useTranslations("recording.meetings");
  const lc = useIntlLocale();
  if (meetings.length === 0) return null;
  return (
    <section className="ont-card rounded-2xl p-5">
      <h2 className="flex items-center gap-2 text-sm font-medium">
        <CalendarClock className="size-4 text-violet-600 dark:text-violet-400" aria-hidden />
        {t("title")}
      </h2>
      <ul className="mt-3 divide-y">
        {meetings.map((m) => (
          <li key={`${m.title}-${m.when_text}`} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{m.title}</p>
              <p className="text-sm text-muted-foreground">
                {m.date ? formatIsoDate(m.date, lc) : m.when_text}
                {m.time ? ` · ${m.time}` : ""}
                {m.date && m.when_text ? ` · «${m.when_text}»` : ""}
                {m.t != null && (
                  <>
                    {" "}
                    · <Timestamp t={m.t} />
                  </>
                )}
              </p>
            </div>
            {m.date ? (
              <AddToCalendar
                item={{
                  uid: meetingUid(recordingId, m),
                  title: `📅 ${m.title}`,
                  date: m.date,
                  ...(m.time ? { time: m.time } : {}),
                  ...(m.duration_min ? { durationMin: m.duration_min } : {}),
                  description: `${title} · ${m.when_text}`,
                  path: `/recordings/${recordingId}${m.t != null ? `?t=${Math.floor(m.t)}` : ""}`,
                }}
              />
            ) : (
              <span className="text-xs text-muted-foreground">{t("noDate")}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

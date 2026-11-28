"use client";

import { CalendarPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buildIcs, type CalendarItem, googleCalendarUrl } from "@/lib/calendar";

/**
 * "Add to calendar" for one deadline/task: a pre-filled Google Calendar event or an .ics file
 * (Apple Calendar, Outlook). Built in the browser on click; the user saves it, nothing automatic.
 */
export function AddToCalendar({ item }: { item: Omit<CalendarItem, "url"> & { path: string } }) {
  const t = useTranslations("calendar");
  const full = (): CalendarItem => ({ ...item, url: `${window.location.origin}${item.path}` });
  const downloadIcs = () => {
    const blob = new Blob([buildIcs([full()], { name: item.title })], { type: "text/calendar" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${
      item.title
        .replace(/[^\p{L}\p{N} _-]/gu, "")
        .trim()
        .slice(0, 60) || "plazo"
    }.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={t("add")}
            title={t("add")}
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          />
        }
      >
        <CalendarPlus className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem
          onClick={() => window.open(googleCalendarUrl(full()), "_blank", "noopener,noreferrer")}
        >
          {t("google")}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={downloadIcs}>{t("ics")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

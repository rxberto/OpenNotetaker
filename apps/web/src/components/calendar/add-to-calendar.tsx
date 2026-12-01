"use client";

import { CalendarCheck2, CalendarPlus, ExternalLink, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { confirmAddToGoogleCalendar } from "@/app/(app)/calendar-actions";
import { GoogleCalendarLogo } from "@/components/brand/google-logos";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buildIcs, type CalendarItem, googleCalendarUrl } from "@/lib/calendar";
import { formatIsoDate } from "@/lib/format";
import { useIntlLocale } from "@/lib/use-intl-locale";
import { useGoogleCalendar } from "./google-calendar-context";

/**
 * "Add to calendar" for one deadline/task:
 * - Google Calendar connected → a confirmation dialog; only "Add" creates the event (in the app's
 *   own "OpenNotetaker" calendar). Nothing is ever added without that click.
 * - otherwise a pre-filled Google event the user saves, or an .ics (Apple Calendar, Outlook).
 */
export function AddToCalendar({ item }: { item: Omit<CalendarItem, "url"> & { path: string } }) {
  const t = useTranslations("calendar");
  const google = useGoogleCalendar();
  const lc = useIntlLocale();
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const added = item.uid in google.links;
  const link = google.links[item.uid] ?? null;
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

  const confirm = () =>
    start(async () => {
      const res = await confirmAddToGoogleCalendar(item.uid);
      if (!res.ok) {
        toast.error(t(`errors.${res.code}`));
        return;
      }
      google.markAdded(item.uid, res.link);
      setConfirming(false);
      toast.success(t(res.action === "updated" ? "updated" : "added"), {
        action: res.link
          ? {
              label: t("open"),
              onClick: () => window.open(res.link as string, "_blank", "noopener,noreferrer"),
            }
          : undefined,
      });
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              aria-label={added ? t("inCalendar") : t("add")}
              title={added ? t("inCalendar") : t("add")}
              className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground data-[added=true]:text-emerald-600 dark:data-[added=true]:text-emerald-400"
              data-added={added}
            />
          }
        >
          {added ? <CalendarCheck2 className="size-4" /> : <CalendarPlus className="size-4" />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {google.connected ? (
            <>
              <DropdownMenuItem onClick={() => setConfirming(true)}>
                <GoogleCalendarLogo className="size-4" />
                {added ? t("googleUpdate") : t("googleAdd")}
              </DropdownMenuItem>
              {link && (
                <DropdownMenuItem
                  onClick={() => window.open(link, "_blank", "noopener,noreferrer")}
                >
                  <ExternalLink className="size-4" /> {t("open")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
            </>
          ) : (
            <DropdownMenuItem
              onClick={() =>
                window.open(googleCalendarUrl(full()), "_blank", "noopener,noreferrer")
              }
            >
              <GoogleCalendarLogo className="size-4" /> {t("google")}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={downloadIcs}>
            <CalendarPlus className="size-4" /> {t("ics")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <GoogleCalendarLogo className="size-5" />
              {added ? t("confirm.titleUpdate") : t("confirm.title")}
            </AlertDialogTitle>
            <AlertDialogDescription>{t("confirm.description")}</AlertDialogDescription>
          </AlertDialogHeader>
          <dl className="space-y-2 rounded-xl border bg-muted/40 p-4 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">{t("confirm.event")}</dt>
              <dd className="font-medium break-words">{item.title}</dd>
            </div>
            <div className="flex gap-6">
              <div>
                <dt className="text-xs text-muted-foreground">{t("confirm.date")}</dt>
                <dd>
                  {formatIsoDate(item.date, lc)} ·{" "}
                  {item.time
                    ? `${item.time} (${t("confirm.minutes", { n: item.durationMin ?? 60 })})`
                    : t("confirm.allDay")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("confirm.calendar")}</dt>
                <dd>OpenNotetaker</dd>
              </div>
            </div>
          </dl>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("confirm.cancel")}</AlertDialogCancel>
            <Button onClick={confirm} disabled={pending}>
              {pending ? (
                <Loader2 className="animate-spin" />
              ) : (
                <GoogleCalendarLogo className="size-4" />
              )}
              {added ? t("confirm.update") : t("confirm.add")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

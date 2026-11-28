"use client";

import { CalendarDays, Check, Copy, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createCalendarFeed, disableCalendarFeed } from "@/app/(app)/settings/calendar-actions";
import { Button } from "@/components/ui/button";

/** Settings → Calendar: a private, read-only subscription with every deadline and dated task. */
export function CalendarFeed({ active }: { active: boolean }) {
  const t = useTranslations("settings.calendar");
  const [pending, start] = useTransition();
  const [urls, setUrls] = useState<{ https: string; webcal: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const create = () =>
    start(async () => {
      setUrls(await createCalendarFeed());
      setCopied(false);
    });

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
          <CalendarDays className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-medium">{t("title")}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("description")}</p>
        </div>
      </div>

      {urls ? (
        <div className="space-y-3 rounded-xl border bg-background p-4">
          <p className="text-sm font-medium">{t("once")}</p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-2 text-xs">
              {urls.https}
            </code>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={async () => {
                await navigator.clipboard.writeText(urls.https);
                setCopied(true);
              }}
            >
              {copied ? <Check /> : <Copy />} {copied ? t("copied") : t("copy")}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="rounded-full" render={<a href={urls.webcal} />}>
              {t("openApple")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              render={
                <a
                  href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(urls.webcal)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                />
              }
            >
              {t("openGoogle")}
            </Button>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>{t("howIphone")}</li>
            <li>{t("howGoogle")}</li>
            <li>{t("howOutlook")}</li>
          </ul>
        </div>
      ) : active ? (
        <p className="text-sm text-muted-foreground">{t("active")}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant={active || urls ? "outline" : "default"}
          size="sm"
          className="rounded-full"
          disabled={pending}
          onClick={create}
        >
          {active || urls ? <RefreshCw /> : <CalendarDays />}{" "}
          {active || urls ? t("rotate") : t("create")}
        </Button>
        {(active || urls) && (
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full text-muted-foreground"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await disableCalendarFeed();
                setUrls(null);
                toast.success(t("disabled"));
              })
            }
          >
            {t("disable")}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("privacy")}</p>
    </section>
  );
}

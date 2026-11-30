"use client";

import { Clock3, Eye, Globe, Lock, Share2, Users } from "lucide-react";
import Link from "next/link";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { stopAllSharing, stopSharing } from "@/app/(app)/share-actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ShareRow = {
  recordingId: string;
  title: string | null;
  access: "restricted" | "anyone";
  expiresAt: string | null;
  people: number;
  views: number;
  lastView: string | null;
};

/** Settings → Sharing: everything you share, with one-click revoke (one or all). */
export function SharesCard({ initial }: { initial: ShareRow[] }) {
  const t = useTranslations("settings.sharing");
  const format = useFormatter();
  const nowTick = useNow({ updateInterval: 30_000 });
  const [rows, setRows] = useState(initial);
  const [pending, start] = useTransition();
  const [confirmAll, setConfirmAll] = useState(false);
  const now = new Date();

  const stop = (id: string) =>
    start(async () => {
      const r = await stopSharing(id);
      if (!r.ok) return void toast.error(t("error"));
      setRows((x) => x.filter((row) => row.recordingId !== id));
      toast.success(t("stopped"));
    });

  const stopAll = () =>
    start(async () => {
      const r = await stopAllSharing();
      if (!r.ok) return void toast.error(t("error"));
      setRows([]);
      setConfirmAll(false);
      toast.success(t("stoppedAll", { count: r.count }));
    });

  return (
    <section className="ont-card space-y-4 rounded-2xl p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
          <Share2 className="size-4" aria-hidden />
        </span>
        <div className="space-y-1">
          <h2 className="text-lg font-medium">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <>
          <ul className="divide-y rounded-xl border">
            {rows.map((r) => {
              const expired = r.expiresAt && new Date(r.expiresAt) <= now;
              const Icon = r.access === "anyone" ? Globe : Lock;
              return (
                <li key={r.recordingId} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/recordings/${r.recordingId}`}
                      className="block truncate font-medium hover:underline"
                    >
                      {r.title ?? t("untitled")}
                    </Link>
                    <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      <span>{t(`access.${r.access}`)}</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="size-3" /> {t("people", { count: r.people })}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Eye className="size-3" /> {t("views", { count: r.views })}
                        {r.lastView
                          ? ` · ${format.relativeTime(new Date(r.lastView), nowTick)}`
                          : ""}
                      </span>
                      {r.expiresAt && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1",
                            expired && "font-medium text-destructive",
                          )}
                        >
                          <Clock3 className="size-3" />
                          {expired
                            ? t("expired")
                            : t("expires", {
                                date: format.dateTime(new Date(r.expiresAt), {
                                  dateStyle: "medium",
                                }),
                              })}
                        </span>
                      )}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() => stop(r.recordingId)}
                  >
                    {t("stop")}
                  </Button>
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end">
            {confirmAll ? (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">{t("confirmAll")}</span>
                <Button variant="ghost" size="sm" onClick={() => setConfirmAll(false)}>
                  {t("cancel")}
                </Button>
                <Button variant="destructive" size="sm" disabled={pending} onClick={stopAll}>
                  {t("stopAllConfirm")}
                </Button>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setConfirmAll(true)}>
                {t("stopAll")}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

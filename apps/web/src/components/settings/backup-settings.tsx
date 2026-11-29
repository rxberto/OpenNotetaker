"use client";

import { CheckCircle2, DatabaseBackup, Loader2, Lock, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { backupNow, toggleBackupToDrive } from "@/app/(app)/settings/backup-actions";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

export type BackupRunView = {
  id: string;
  name: string;
  status: string;
  size: string | null;
  drive: boolean;
  when: string;
};

/** Settings → Backups (admins): nightly encrypted dump, optional copy to the admin's Drive. */
export function BackupSettings({
  runs,
  toDrive,
  driveConnected,
}: {
  runs: BackupRunView[];
  toDrive: boolean;
  driveConnected: boolean;
}) {
  const t = useTranslations("settings.backups");
  const router = useRouter();
  const [on, setOn] = useState(toDrive);
  const [busy, start] = useTransition();

  return (
    <section id="backups" className="scroll-mt-20 space-y-5 rounded-2xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
          <DatabaseBackup className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-medium">{t("title")}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
          {t("adminOnly")}
        </span>
      </div>

      <div className="flex items-start gap-3 rounded-xl border bg-muted/30 p-4">
        <div className="min-w-0 flex-1">
          <p id="backup-drive-label" className="text-sm font-medium">
            {t("driveLabel")}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {driveConnected ? t("driveHint") : t("driveNeeded")}
          </p>
        </div>
        <Switch
          checked={on && driveConnected}
          disabled={!driveConnected || busy}
          aria-labelledby="backup-drive-label"
          className="mt-0.5"
          onCheckedChange={(next) => {
            setOn(next);
            start(async () => {
              await toggleBackupToDrive(next);
              toast.success(t(next ? "toast.on" : "toast.off"));
            });
          }}
        />
      </div>

      {runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {runs.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              {r.status === "ok" ? (
                <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <TriangleAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              )}
              <span className="min-w-0 flex-1 truncate">{r.when}</span>
              <span className="text-muted-foreground tabular-nums">{r.size ?? "—"}</span>
              <span className="hidden text-xs text-muted-foreground sm:inline">
                {r.status === "ok" ? t(r.drive ? "drive" : "local") : t("failed")}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <p className="flex flex-1 items-start gap-1.5 text-xs text-muted-foreground">
          <Lock className="mt-px size-3.5 shrink-0" /> {t("encrypted")}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="rounded-full"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const res = await backupNow();
              if (!res.ok) return void toast.error(t("toast.slowDown"));
              toast.success(t("toast.queued"));
              setTimeout(() => router.refresh(), 8000);
            })
          }
        >
          {busy ? <Loader2 className="animate-spin" /> : <DatabaseBackup />} {t("now")}
        </Button>
      </div>
    </section>
  );
}

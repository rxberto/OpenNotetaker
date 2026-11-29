"use client";

import { CheckCircle2, HardDrive, ShieldCheck, TriangleAlert, Unplug } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { connectDrive, removeDrive } from "@/app/(app)/settings/drive-actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type DriveState = {
  status: "active" | "reauth" | "error";
  lastArchive: string | null;
} | null;

/** Settings → Google Drive: a separate, minimal grant (drive.file) for the archive and backups. */
export function DriveConnect({ state, children }: { state: DriveState; children?: ReactNode }) {
  const t = useTranslations("settings.drive");
  const params = useSearchParams();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const result = params.get("drive");
    if (!result) return;
    if (result === "connected") toast.success(t("toast.connected"));
    else
      toast.error(
        t(
          result === "denied" ? "toast.denied" : result === "scope" ? "toast.scope" : "toast.error",
        ),
      );
    router.replace("/settings#drive", { scroll: false });
  }, [params, router, t]);

  const connectButton = (label: string) => (
    <form action={connectDrive}>
      <Button type="submit" className="rounded-full">
        <HardDrive /> {label}
      </Button>
    </form>
  );

  return (
    <section id="drive" className="scroll-mt-20 space-y-5 rounded-2xl border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted">
          <HardDrive className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-medium">{t("title")}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("description")}</p>
        </div>
        {state && (
          <span
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium",
              state.status === "active" &&
                "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
              state.status === "reauth" && "bg-amber-500/15 text-amber-700 dark:text-amber-300",
              state.status === "error" && "bg-muted text-muted-foreground",
            )}
          >
            {state.status === "active" ? (
              <CheckCircle2 className="size-3.5" />
            ) : (
              <TriangleAlert className="size-3.5" />
            )}
            {t(`status.${state.status}`)}
          </span>
        )}
      </div>

      {!state && connectButton(t("connect"))}

      {state?.status === "reauth" && (
        <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
          <p className="text-sm">{t("reauthText")}</p>
          {connectButton(t("reconnect"))}
        </div>
      )}

      {state && children}

      {state && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm text-muted-foreground">
            {state.lastArchive ? t("lastArchive", { when: state.lastArchive }) : t("neverArchived")}
          </p>
          {confirming ? (
            <span className="flex items-center gap-2">
              <span className="text-sm">{t("confirmDisconnect")}</span>
              <Button
                variant="destructive"
                size="sm"
                className="rounded-full"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await removeDrive();
                    setConfirming(false);
                    toast.success(t("toast.disconnected"));
                  })
                }
              >
                {t("disconnect")}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                {t("cancel")}
              </Button>
            </span>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full text-muted-foreground"
              onClick={() => setConfirming(true)}
            >
              <Unplug /> {t("disconnect")}
            </Button>
          )}
        </div>
      )}
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="mt-px size-3.5 shrink-0" /> {t("scopeNote")}
      </p>
    </section>
  );
}

"use client";

import { FileText, FolderOpen, Loader2, UploadCloud } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { archiveExisting, toggleArchive } from "@/app/(app)/settings/drive-actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Settings → Google Drive → automatic archive switch (off by default) + backlog button. */
export function DriveArchive({
  enabled,
  archived,
  pending,
  disabled,
}: {
  enabled: boolean;
  archived: number;
  pending: number;
  disabled: boolean;
}) {
  const t = useTranslations("settings.drive.archive");
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [busy, start] = useTransition();

  return (
    <div className="space-y-4 rounded-xl border bg-muted/30 p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p id="archive-label" className="text-sm font-medium">
            {t("label")}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("hint")}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="archive-label"
          disabled={disabled || busy}
          onClick={() => {
            const next = !on;
            setOn(next);
            start(async () => {
              await toggleArchive(next);
              toast.success(t(next ? "toast.on" : "toast.off"));
            });
          }}
          className={cn(
            "relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
            on ? "bg-primary" : "bg-input dark:bg-input/80",
          )}
        >
          <span
            className={cn(
              "pointer-events-none block size-5 rounded-full bg-background shadow-sm ring-0 transition-transform",
              on ? "translate-x-5" : "translate-x-0.5",
            )}
          />
        </button>
      </div>

      <div className="space-y-1.5 rounded-lg bg-background/60 p-3 text-xs text-muted-foreground">
        <p className="flex items-center gap-2">
          <FolderOpen className="size-3.5 shrink-0" />
          <span className="font-mono">{t("folder")}</span>
        </p>
        <p className="flex items-center gap-2">
          <FileText className="size-3.5 shrink-0" /> {t("files")}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-muted-foreground">{t("archived", { count: archived })}</p>
        {on && pending > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="rounded-full"
            disabled={disabled || busy}
            onClick={() =>
              start(async () => {
                const res = await archiveExisting();
                if (!res.ok) return void toast.error(t("toast.slowDown"));
                toast.success(t("toast.queued", { count: res.count }));
                setTimeout(() => router.refresh(), 5000);
              })
            }
          >
            {busy ? <Loader2 className="animate-spin" /> : <UploadCloud />}
            {t("backlog", { count: pending })}
          </Button>
        )}
      </div>
    </div>
  );
}

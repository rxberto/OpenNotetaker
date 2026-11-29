"use client";

import { Radio, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { syncPlaudNow } from "@/app/(app)/settings/plaud-actions";
import { cn } from "@/lib/utils";

/** Plaud at a glance: recordings arrive on their own, so show that it's working. */
export function PlaudStatus({
  status,
  lastSyncAt,
}: {
  status: "active" | "reauth" | "error" | null;
  lastSyncAt: string | null;
}) {
  const t = useTranslations("home.plaud");
  const format = useFormatter();
  const now = useNow({ updateInterval: 30_000 });
  const [pending, start] = useTransition();

  if (!status) {
    return (
      <Link
        href="/settings?tab=connections"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <Radio className="size-4" aria-hidden />
        <span className="underline-offset-2 hover:underline">{t("connect")}</span>
      </Link>
    );
  }
  const ok = status === "active";
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
      <span
        className={cn("size-2 rounded-full", ok ? "bg-emerald-500" : "bg-amber-500")}
        aria-hidden
      />
      {ok ? (
        <span>
          {lastSyncAt
            ? t("synced", { when: format.relativeTime(new Date(lastSyncAt), now) })
            : t("connected")}
        </span>
      ) : (
        <Link
          href="/settings?tab=connections"
          className="text-amber-700 hover:underline dark:text-amber-400"
        >
          {t("needsAttention")}
        </Link>
      )}
      {ok && (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await syncPlaudNow();
              if (res.ok) toast.success(t("syncing"));
            })
          }
          className="inline-flex items-center gap-1 text-foreground/80 hover:text-foreground"
        >
          <RefreshCw className={cn("size-3.5", pending && "animate-spin")} aria-hidden />
          {t("syncNow")}
        </button>
      )}
    </div>
  );
}

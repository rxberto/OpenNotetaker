"use client";

import { AudioLines, ShieldCheck, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { forgetMyVoice } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";

/** "Recognise my voice": status, how to turn it on, and deletion. */
export function VoiceCard({ enrolledAt }: { enrolledAt: string | null }) {
  const t = useTranslations("settings.voice");
  const format = useFormatter();
  const [pending, start] = useTransition();
  return (
    <section className="ont-card space-y-4 rounded-2xl p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-muted">
          <AudioLines className="size-4" aria-hidden />
        </span>
        <div className="space-y-1">
          <h2 className="text-lg font-medium">{t("title")}</h2>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
      </div>
      {enrolledAt ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm">
          <span className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
            {t("active", { date: format.dateTime(new Date(enrolledAt), { dateStyle: "medium" }) })}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await forgetMyVoice();
                toast.success(t("deleted"));
              })
            }
          >
            <Trash2 /> {t("delete")}
          </Button>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
          {t("howTo")}
        </p>
      )}
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {t("privacy")}
      </p>
    </section>
  );
}

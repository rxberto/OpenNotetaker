import type { RecordingStatus } from "@opennotetaker/core";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { RetryButton } from "./recording-actions";

const ORDER = ["uploaded", "transcribing", "analyzing", "done"] as const;

function stepIndex(status: RecordingStatus): number {
  if (status === "transcribing") return 1;
  if (status === "transcribed" || status === "analyzing") return 2;
  if (status === "done") return 3;
  return 0;
}

export function ProcessingState({
  id,
  status,
  errorKind,
  errorMsg,
}: {
  id: string;
  status: RecordingStatus;
  errorKind: string | null;
  errorMsg: string | null;
}) {
  const t = useTranslations("recording");
  if (status === "failed" || status === "quota_blocked") {
    return (
      <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div className="flex-1 space-y-1">
            <p className="font-medium">{t("failed.title")}</p>
            <p className="text-sm text-muted-foreground">
              {status === "quota_blocked" || errorKind === "quota" ? t("failed.quota") : errorMsg}
            </p>
          </div>
          <RetryButton id={id} />
        </div>
      </div>
    );
  }

  const current = stepIndex(status);
  return (
    <div className="rounded-2xl border bg-card p-6">
      <p className="font-medium">{t("processing.title")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t("processing.description")}</p>
      <ol className="mt-6 grid grid-cols-4 gap-2">
        {ORDER.map((step, i) => (
          <li key={step} className="space-y-2">
            <div
              className={cn(
                "h-1.5 rounded-full bg-muted",
                i < current && "bg-foreground",
                i === current && "animate-pulse bg-foreground/60",
              )}
            />
            <p
              className={cn(
                "flex items-center gap-1 text-xs",
                i <= current ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {i < current ? (
                <Check className="size-3" />
              ) : i === current ? (
                <Loader2 className="size-3 animate-spin" />
              ) : null}
              {t(`processing.steps.${step}`)}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

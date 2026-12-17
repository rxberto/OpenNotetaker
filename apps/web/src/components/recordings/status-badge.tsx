import type { RecordingStatus } from "@opennotetaker/core";
import { AlertCircle, CheckCircle2, Clock, Loader2, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const ACTIVE = new Set<RecordingStatus>([
  "discovered",
  "downloading",
  "stored",
  "transcribing",
  "transcribed",
  "analyzing",
]);

export function StatusBadge({
  status,
  className,
}: {
  /** "awaiting": downloaded, waiting for the user's "Generate". */
  status: RecordingStatus | "awaiting";
  className?: string;
}) {
  const t = useTranslations("status");
  const active = status !== "awaiting" && ACTIVE.has(status);
  const Icon =
    status === "done"
      ? CheckCircle2
      : status === "failed"
        ? AlertCircle
        : status === "awaiting"
          ? Sparkles
          : active
            ? Loader2
            : Clock;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        status === "done" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        status === "failed" && "bg-red-500/10 text-red-700 dark:text-red-300",
        status === "quota_blocked" && "bg-amber-500/10 text-amber-700 dark:text-amber-300",
        status === "awaiting" && "bg-violet-500/10 text-violet-700 dark:text-violet-300",
        active && "bg-sky-500/10 text-sky-700 dark:text-sky-300",
        className,
      )}
    >
      <Icon className={cn("size-3", active && "animate-spin")} aria-hidden />
      {t(status)}
    </span>
  );
}

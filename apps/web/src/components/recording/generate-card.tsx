"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useTransition } from "react";
import { toast } from "sonner";
import { generateRecording } from "@/app/(app)/actions";

/** Three sparkles filled with the button ring's gradient (violet → sky → green). */
function GradientSparkles({ className }: { className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="0.55" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#4ade80" />
        </linearGradient>
      </defs>
      <g fill={`url(#${id})`}>
        <path d="M10 4Q10 12 18 12Q10 12 10 20Q10 12 2 12Q10 12 10 4Z" />
        <path d="M19.5 1.5Q19.5 4.5 22.5 4.5Q19.5 4.5 19.5 7.5Q19.5 4.5 16.5 4.5Q19.5 4.5 19.5 1.5Z" />
        <path d="M19 16.5Q19 19 21.5 19Q19 19 19 21.5Q19 19 16.5 19Q19 19 19 16.5Z" />
      </g>
    </svg>
  );
}

/**
 * A Plaud recording imported with automatic processing off: the audio is here (the player above
 * plays it) and nothing has been spent. "Generate" transcribes and analyses it.
 */
export function GenerateCard({ id, costLabel }: { id: string; costLabel: string | null }) {
  const t = useTranslations("recording.generate");
  const [pending, start] = useTransition();
  return (
    <section className="space-y-5 ont-card rounded-2xl p-5 sm:p-6">
      <div className="space-y-1">
        <p className="font-medium">{t("title")}</p>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              await generateRecording(id);
              toast.success(t("started"));
            } catch {
              toast.error(t("error"));
            }
          })
        }
        className="block w-full rounded-full bg-[linear-gradient(90deg,#8b5cf6,#38bdf8_55%,#4ade80)] p-[2px] shadow-[0_0_32px_-10px_rgba(56,189,248,0.6)] transition-transform outline-none focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.99] disabled:opacity-70"
      >
        <span className="flex h-14 items-center justify-center gap-2.5 rounded-full bg-white text-lg font-semibold text-neutral-950">
          {pending ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : (
            <GradientSparkles className="size-6" />
          )}
          {t("button")}
        </span>
      </button>
      {costLabel && (
        <p className="text-center text-xs text-muted-foreground">
          {t("cost", { value: costLabel })}
        </p>
      )}
    </section>
  );
}

"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setLocaleAction } from "@/app/actions";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "es", label: "Español" },
  { value: "en", label: "English" },
] as const;

/** Segmented control for the UI language (labels in their own language, never translated). */
export function LanguagePicker({
  value,
  label,
  className,
}: {
  value: "auto" | "es" | "en";
  label: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <fieldset className={cn("flex items-center gap-2", className)} disabled={pending}>
      <legend className="sr-only">{label}</legend>
      <Languages className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="inline-flex rounded-full border p-0.5 max-sm:flex-1">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() =>
              start(async () => {
                await setLocaleAction(o.value);
                router.refresh();
              })
            }
            className={cn(
              "ont-press rounded-full px-3 py-1 text-xs transition-colors max-sm:flex-1 max-sm:py-2 max-sm:text-sm",
              value === o.value
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

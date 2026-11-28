import { parseEmphasis } from "@/lib/emphasis";
import { cn } from "@/lib/utils";

/** Renders model text with safe `**bold**` emphasis (no HTML, ever). */
export function Emph({ text, className }: { text: string; className?: string }) {
  return (
    <span className={className}>
      {parseEmphasis(text).map((r, i) =>
        r.strong ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static runs of one string
          <strong key={i} className={cn("font-semibold text-foreground")}>
            {r.text}
          </strong>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static runs of one string
          <span key={i}>{r.text}</span>
        ),
      )}
    </span>
  );
}

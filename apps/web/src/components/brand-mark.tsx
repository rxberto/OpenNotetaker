import { AudioLines } from "lucide-react";
import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg border bg-card text-foreground",
        className,
      )}
    >
      <AudioLines className="size-4" aria-hidden />
    </span>
  );
}

"use client";

import { ArrowUp, Loader2 } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** ChatGPT-style composer: auto-growing textarea, tools on the left, send on the right. */
export function ChatComposer({
  value,
  onChange,
  onSubmit,
  busy,
  placeholder,
  sendLabel,
  tools,
  hero = false,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  busy: boolean;
  placeholder: string;
  sendLabel: string;
  tools?: ReactNode;
  /** Larger, centred version for the empty state. */
  hero?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: resize when the text changes
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [value]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className={cn(
        "w-full rounded-[28px] border bg-card shadow-sm transition-shadow focus-within:border-foreground/25 focus-within:shadow-md",
        hero ? "p-3" : "p-2",
      )}
    >
      <textarea
        ref={ref}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSubmit();
          }
        }}
        placeholder={placeholder}
        maxLength={4000}
        aria-label={placeholder}
        className={cn(
          "w-full resize-none bg-transparent px-3 text-[15px] outline-none placeholder:text-muted-foreground",
          hero ? "min-h-16 py-2" : "min-h-10 py-2",
        )}
      />
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">{tools}</div>
        <button
          type="submit"
          disabled={busy || !value.trim()}
          aria-label={sendLabel}
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity disabled:opacity-30"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
        </button>
      </div>
    </form>
  );
}

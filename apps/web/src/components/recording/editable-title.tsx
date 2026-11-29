"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { renameRecording } from "@/app/(app)/actions";
import { cn } from "@/lib/utils";

/**
 * The recording's title, editable in place: tap it, type, Enter (or leave the field) saves,
 * Esc cancels. Until you rename it, the title is the one the analysis wrote.
 */
export function EditableTitle({
  id,
  title,
  className,
}: {
  id: string;
  title: string;
  className?: string;
}) {
  const t = useTranslations("recording");
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [shown, setShown] = useState(title);
  const [, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setShown(title), [title]);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const save = () => {
    const next = value.replace(/\s+/g, " ").trim();
    setEditing(false);
    if (!next || next === shown) {
      setValue(shown);
      return;
    }
    setShown(next);
    start(() => renameRecording(id, next));
  };

  if (editing) {
    return (
      <input
        ref={input}
        value={value}
        maxLength={120}
        aria-label={t("rename")}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") {
            setValue(shown);
            setEditing(false);
          }
        }}
        className={cn(
          "w-full rounded-lg border bg-background px-2 py-0.5 outline-none focus:ring-3 focus:ring-ring/40",
          className,
        )}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => {
        setValue(shown);
        setEditing(true);
      }}
      title={t("renameHint")}
      className={cn(
        "group -mx-1 inline-flex max-w-full items-center gap-2 rounded-lg px-1 text-left transition-colors hover:bg-muted/60",
        className,
      )}
    >
      <span className="text-balance">{shown}</span>
      <Pencil
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 max-md:hidden"
      />
    </button>
  );
}

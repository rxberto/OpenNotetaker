"use client";

import { Scissors, SplitSquareHorizontal, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { editRecording } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { parseClock } from "@/lib/clock-input";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import { usePlayer } from "./player";

type Mode = "remove" | "separate" | "trim";

/**
 * "Edit the recording": remove a stretch (a break), separate one into a new recording (copied or
 * moved out), or trim the start and the end. Times in mm:ss, each can take the player's current
 * position. What gets removed is irreversible, and the dialog says exactly what happens.
 */
export function EditDialog({
  id,
  durationS,
  open,
  onOpenChange,
}: {
  id: string;
  durationS: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("recording.edit");
  const router = useRouter();
  const { currentTime } = usePlayer();
  const [mode, setMode] = useState<Mode>("remove");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [title, setTitle] = useState("");
  const [move, setMove] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const a = parseClock(from);
  const b = parseClock(to);
  // Trim: empty "from" = from the start, empty "to" = to the end.
  const trimStart = mode === "trim" ? (from.trim() ? a : 0) : a;
  const trimEnd = mode === "trim" ? (to.trim() ? b : durationS) : b;
  const removed =
    mode === "trim" && trimStart !== null && trimEnd !== null
      ? trimStart + Math.max(0, durationS - trimEnd)
      : a !== null && b !== null
        ? b - a
        : 0;
  const inRange = (x: number | null) => x !== null && x >= 0 && x <= durationS + 0.5;
  const valid =
    mode === "trim"
      ? inRange(trimStart) &&
        inRange(trimEnd) &&
        (trimEnd as number) - (trimStart as number) > 1 &&
        removed >= 1
      : inRange(a) &&
        inRange(b) &&
        (b as number) - (a as number) >= 1 &&
        (mode === "separate" ? true : (b as number) - (a as number) < durationS - 1);

  const submit = () =>
    start(async () => {
      if (!valid) return;
      const ok = await editRecording(
        id,
        mode === "trim"
          ? {
              remove: [
                ...((trimStart as number) >= 1 ? [{ start: 0, end: trimStart as number }] : []),
                ...((trimEnd as number) <= durationS - 1
                  ? [{ start: trimEnd as number, end: durationS }]
                  : []),
              ],
              extract: null,
            }
          : mode === "remove"
            ? { remove: [{ start: a as number, end: b as number }], extract: null }
            : {
                remove: [],
                extract: {
                  start: a as number,
                  end: b as number,
                  title: title.trim() || null,
                  keepInOriginal: !move,
                },
              },
      );
      if (!ok) {
        setError(t("failed"));
        return;
      }
      toast.success(t(`done.${mode}`));
      setFrom("");
      setTo("");
      setTitle("");
      setError(null);
      onOpenChange(false);
      router.refresh();
    });

  const timeField = (key: "from" | "to", value: string, set: (v: string) => void) => (
    <div className="space-y-1.5 text-sm">
      <label htmlFor={`edit-${key}`} className="font-medium">
        {t(mode === "trim" ? `trim.${key}` : key)}
      </label>
      <Input
        id={`edit-${key}`}
        inputMode="numeric"
        placeholder={
          mode === "trim" ? (key === "from" ? "00:00" : formatClock(durationS)) : "mm:ss"
        }
        value={value}
        onChange={(e) => set(e.target.value)}
        aria-invalid={value !== "" && parseClock(value) === null}
      />
      <button
        type="button"
        onClick={() => set(formatClock(Math.round(currentTime)))}
        className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
      >
        {t("useCurrent", { time: formatClock(Math.round(currentTime)) })}
      </button>
    </div>
  );

  const modes: { key: Mode; icon: typeof Scissors }[] = [
    { key: "remove", icon: Trash2 },
    { key: "separate", icon: SplitSquareHorizontal },
    { key: "trim", icon: Scissors },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scissors className="size-4" /> {t("title")}
          </DialogTitle>
          <DialogDescription>{t(`description.${mode}`)}</DialogDescription>
        </DialogHeader>
        <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 text-sm">
          {modes.map(({ key, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              onClick={() => {
                setMode(key);
                setError(null);
              }}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 font-medium text-muted-foreground",
                mode === key && "bg-background text-foreground shadow-sm",
              )}
            >
              <Icon className="size-3.5" /> {t(`modes.${key}`)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {timeField("from", from, setFrom)}
          {timeField("to", to, setTo)}
        </div>
        {mode === "separate" && (
          <div className="space-y-3 text-sm">
            <div className="space-y-1.5">
              <label htmlFor="edit-title" className="font-medium">
                {t("newTitle")}
              </label>
              <Input
                id="edit-title"
                value={title}
                maxLength={200}
                placeholder={t("newTitlePlaceholder")}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={move}
                onChange={(e) => setMove(e.target.checked)}
                className="mt-0.5 size-4"
              />
              <span>{t("move")}</span>
            </label>
          </div>
        )}
        {valid && (
          <p className="rounded-xl bg-muted px-3 py-2 text-sm">
            {mode === "separate"
              ? t("summary.separate", {
                  length: formatClock((b as number) - (a as number)),
                  from: formatClock(a as number),
                  to: formatClock(b as number),
                })
              : t("summary.remove", { length: formatClock(removed) })}
          </p>
        )}
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          {mode === "separate" ? (
            <>
              <li>{t("effects.newRecording")}</li>
              {move ? <li>{t("effects.movedOut")}</li> : <li>{t("effects.copyOnly")}</li>}
            </>
          ) : (
            <>
              <li>{t("effects.audio")}</li>
              <li>{t("effects.analysis")}</li>
              <li>{t("effects.chat")}</li>
              <li>{t("effects.outside")}</li>
            </>
          )}
        </ul>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button
            variant={mode === "separate" && !move ? "default" : "destructive"}
            disabled={!valid || pending}
            onClick={submit}
          >
            {t(`confirm.${mode}`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

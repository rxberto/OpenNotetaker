"use client";

import { Scissors } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { removeStretch } from "@/app/(app)/actions";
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
import { usePlayer } from "./player";

/**
 * "Remove a stretch" (someone left the room, a private aside): from/to in mm:ss, each can take the
 * player's current position. Irreversible: the dialog says exactly what goes.
 */
export function TrimDialog({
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
  const t = useTranslations("recording.trim");
  const { currentTime } = usePlayer();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const a = parseClock(from);
  const b = parseClock(to);
  const valid =
    a !== null && b !== null && b - a >= 1 && b <= durationS + 0.5 && b - a < durationS - 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scissors className="size-4" /> {t("title")}
          </DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["from", from, setFrom],
              ["to", to, setTo],
            ] as const
          ).map(([key, value, set]) => (
            <label key={key} className="space-y-1.5 text-sm">
              <span className="font-medium">{t(key)}</span>
              <Input
                inputMode="numeric"
                placeholder="mm:ss"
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
            </label>
          ))}
        </div>
        {valid && (
          <p className="rounded-xl bg-muted px-3 py-2 text-sm">
            {t("summary", { length: formatClock(b - a), from: formatClock(a), to: formatClock(b) })}
          </p>
        )}
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          <li>{t("effects.audio")}</li>
          <li>{t("effects.analysis")}</li>
          <li>{t("effects.chat")}</li>
          <li>{t("effects.outside")}</li>
        </ul>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <Button
            variant="destructive"
            disabled={!valid || pending}
            onClick={() =>
              start(async () => {
                if (a === null || b === null) return;
                const ok = await removeStretch(id, a, b);
                if (ok) {
                  setFrom("");
                  setTo("");
                  setError(null);
                  onOpenChange(false);
                } else setError(t("failed"));
              })
            }
          >
            <Scissors /> {t("confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

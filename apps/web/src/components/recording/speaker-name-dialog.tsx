"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { rememberMyVoice, renameSpeaker } from "@/app/(app)/actions";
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

/**
 * Names one speaker of this recording. Quick picks: you (your profile name) and names already
 * used in the recording. "Remove name" goes back to the AI's suggestion.
 */
export function SpeakerNameDialog({
  recordingId,
  label,
  current,
  named,
  suggestions,
  open,
  onOpenChange,
  me = null,
}: {
  recordingId: string;
  label: string;
  current: string;
  /** Whether the user already named this speaker (enables "remove name"). */
  named: boolean;
  suggestions: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The signed-in user's name: enables "this is me, remember my voice". */
  me?: string | null;
}) {
  const t = useTranslations("recording.transcript.speakerName");
  const [value, setValue] = useState(current);
  const [pending, start] = useTransition();
  const [isMe, setIsMe] = useState(false);
  useEffect(() => {
    if (open) {
      setValue(current);
      setIsMe(false);
    }
  }, [open, current]);

  const save = (name: string | null) =>
    start(async () => {
      await renameSpeaker(recordingId, label, name);
      if (isMe && name) {
        await rememberMyVoice(recordingId, label);
        toast.success(t("voiceQueued"));
      }
      onOpenChange(false);
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title", { name: current })}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) save(value);
          }}
        >
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={60}
            autoFocus
            // Pre-selected: typing replaces the current name instead of appending to it.
            onFocus={(e) => e.currentTarget.select()}
            aria-label={t("label")}
            placeholder={t("placeholder")}
          />
          {me && (
            <label className="flex items-start gap-3 rounded-xl border p-3 text-sm">
              <input
                type="checkbox"
                checked={isMe}
                onChange={(e) => {
                  setIsMe(e.target.checked);
                  if (e.target.checked) setValue(me);
                }}
                className="mt-0.5 size-4 accent-foreground"
              />
              <span className="space-y-1">
                <span className="block font-medium">{t("thisIsMe")}</span>
                <span className="block text-xs text-muted-foreground">{t("voiceConsent")}</span>
              </span>
            </label>
          )}
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setValue(s)}
                  className="ont-press rounded-full border px-3 py-1 text-sm hover:bg-muted"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            {named ? (
              <Button type="button" variant="ghost" disabled={pending} onClick={() => save(null)}>
                {t("reset")}
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={pending || !value.trim()}>
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

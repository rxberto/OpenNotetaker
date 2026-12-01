"use client";

import type { TimedSegment } from "@opennotetaker/audio";
import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { editSegment, redoAnalysis } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatClock } from "@/lib/format";

/** While correcting: tap a sentence to fix it; redo the analysis once when done. */
export function CorrectBanner({ recordingId }: { recordingId: string }) {
  const t = useTranslations("recording.transcript.correcting");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-sm dark:border-sky-400/20 dark:bg-sky-400/[0.06]">
      <span>{t("hint")}</span>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            if (await redoAnalysis(recordingId)) {
              toast.success(t("redoing"));
              router.refresh();
            }
          })
        }
      >
        <RefreshCw className={pending ? "animate-spin" : undefined} /> {t("redo")}
      </Button>
    </div>
  );
}

/** Fix the text of one sentence (a misheard name or figure). The audio doesn't change. */
export function SegmentEditor({
  recordingId,
  segment,
  onClose,
}: {
  recordingId: string;
  segment: TimedSegment;
  onClose: () => void;
}) {
  const t = useTranslations("recording.transcript.correcting");
  const router = useRouter();
  const [text, setText] = useState(segment.text);
  const [pending, start] = useTransition();
  const title = t("title", { time: formatClock(segment.start) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          rows={5}
          aria-label={title}
          className="w-full resize-y rounded-xl border bg-background px-3 py-2 text-[15px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            disabled={pending || !text.trim() || text.trim() === segment.text}
            onClick={() =>
              start(async () => {
                if (await editSegment(recordingId, segment.start, text)) {
                  toast.success(t("saved"));
                  onClose();
                  router.refresh();
                } else toast.error(t("failed"));
              })
            }
          >
            {t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

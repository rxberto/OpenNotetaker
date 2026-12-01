"use client";

import {
  AudioLines,
  FileDown,
  Loader2,
  MessagesSquare,
  MoreHorizontal,
  Pencil,
  RotateCw,
  Scissors,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  deleteRecording,
  renameRecording,
  retranscribeRecording,
  retryRecording,
} from "@/app/(app)/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { EditDialog } from "./edit-dialog";
import { usePdfDownload } from "./pdf-download";

/** Prominent PDF download, next to the title. */
export function PdfButton({ id }: { id: string }) {
  const t = useTranslations("recording");
  const pdf = usePdfDownload(id);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="rounded-full"
        aria-label={t("downloadPdf")}
        disabled={pdf.busy}
        onClick={pdf.download}
      >
        {pdf.busy ? <Loader2 className="animate-spin" /> : <FileDown />}
        <span className="hidden sm:inline">{t("downloadPdf")}</span>
      </Button>
      {pdf.overlay}
    </>
  );
}

export function RetryButton({ id }: { id: string }) {
  const t = useTranslations("recording");
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() => start(() => retryRecording(id))}
    >
      <RotateCw className={pending ? "animate-spin" : undefined} />
      {t("retry")}
    </Button>
  );
}

export function RecordingMenu({
  id,
  title,
  retranscribe = null,
  trimDurationS = null,
}: {
  id: string;
  title: string;
  /** "Remove a stretch": the recording's length when it can be trimmed (finished), else null. */
  trimDurationS?: number | null;
  /** Re-transcribe with the other provider (only when it has a key). */
  retranscribe?: { provider: "mistral" | "elevenlabs"; costLabel: string } | null;
}) {
  const t = useTranslations("recording");
  const [confirmStt, setConfirmStt] = useState(false);
  const [trimming, setTrimming] = useState(false);
  const pdf = usePdfDownload(id);
  const [confirm, setConfirm] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(title);
  const [pending, start] = useTransition();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon" aria-label={t("moreActions")} />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={pdf.download}>
            <FileDown /> {t("downloadPdf")}
          </DropdownMenuItem>
          <DropdownMenuItem render={<a href={`/chat?recording=${id}`} />}>
            <MessagesSquare /> {t("askInChat")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <Pencil /> {t("rename")}
          </DropdownMenuItem>
          {retranscribe && (
            <DropdownMenuItem onClick={() => setConfirmStt(true)}>
              <AudioLines />{" "}
              {t("retranscribe.menu", {
                provider: t(`retranscribe.providers.${retranscribe.provider}`),
              })}
            </DropdownMenuItem>
          )}
          {trimDurationS ? (
            <DropdownMenuItem onClick={() => setTrimming(true)}>
              <Scissors /> {t("edit.menu")}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>
            <Trash2 /> {t("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {pdf.overlay}
      {trimDurationS ? (
        <EditDialog id={id} durationS={trimDurationS} open={trimming} onOpenChange={setTrimming} />
      ) : null}
      {retranscribe && (
        <AlertDialog open={confirmStt} onOpenChange={setConfirmStt}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t("retranscribe.title", {
                  provider: t(`retranscribe.providers.${retranscribe.provider}`),
                })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("retranscribe.description", { cost: retranscribe.costLabel })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await retranscribeRecording(id, retranscribe.provider);
                    setConfirmStt(false);
                  })
                }
              >
                {t("retranscribe.confirm")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("rename")}</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              start(async () => {
                await renameRecording(id, name);
                setRenaming(false);
              });
            }}
            className="space-y-4"
          >
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              autoFocus
            />
            <DialogFooter>
              <Button type="submit" disabled={pending || !name.trim()}>
                {t("rename")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={() => start(() => deleteRecording(id))}
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

"use client";

import { Camera, ImageIcon, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { deletePhoto } from "@/app/(app)/actions";
import { Emph } from "@/components/emph";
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

export interface PhotoItem {
  id: string;
  t: number;
  caption: string | null;
  pending: boolean;
  unexplained: boolean;
  orientation: number;
  src: string;
}

const MAX_SIDE = 2048;

/**
 * Shrinks the photo in the browser before sending (≈ 0.5 MB instead of 3–5 MB): the upload fits
 * any proxy, the browser applies the camera's rotation, and re-encoding already drops the
 * metadata (the server strips it again anyway).
 */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.85),
  );
}

/**
 * "Photo" in the player: pick or take a photo (a slide, a whiteboard). The minute is suggested
 * from when the photo was taken (if it falls inside the recording) or the player's position.
 */
export function PhotoButton({
  recordingId,
  recordedAt,
  durationS,
}: {
  recordingId: string;
  recordedAt: string | null;
  durationS: number;
}) {
  const t = useTranslations("recording.photos");
  const router = useRouter();
  const { currentTime } = usePlayer();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [minute, setMinute] = useState("");
  const [fromPhoto, setFromPhoto] = useState(false);
  const [pending, start] = useTransition();

  const pick = (f: File | undefined) => {
    if (!f) return;
    const offset = recordedAt ? (f.lastModified - new Date(recordedAt).getTime()) / 1000 : -1;
    const inside = offset >= 0 && offset <= durationS;
    setFromPhoto(inside);
    setMinute(formatClock(Math.round(inside ? offset : currentTime)));
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };
  const close = () => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    if (input.current) input.current.value = "";
  };
  const second = parseClock(minute);
  const valid = second !== null && second <= durationS;

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => pick(e.target.files?.[0])}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        aria-label={t("button")}
        title={t("hint")}
        className="flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium hover:bg-muted"
      >
        <Camera className="size-3.5 text-sky-600 dark:text-sky-400" aria-hidden />
        <span className="max-sm:sr-only">{t("button")}</span>
      </button>
      <Dialog open={!!file} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>
          {preview && (
            // biome-ignore lint/performance/noImgElement: local object URL preview
            <img
              src={preview}
              alt=""
              className="max-h-64 w-full rounded-xl object-contain bg-muted"
            />
          )}
          <div className="space-y-1.5 text-sm">
            <label htmlFor="photo-minute" className="font-medium">
              {t("minute")}
            </label>
            <Input
              id="photo-minute"
              inputMode="numeric"
              value={minute}
              onChange={(e) => setMinute(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {fromPhoto ? t("fromPhoto") : t("fromPlayer")}
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={close}>
              {t("cancel")}
            </Button>
            <Button
              disabled={!valid || pending}
              onClick={() =>
                start(async () => {
                  if (!file || second === null) return;
                  try {
                    const body = new FormData();
                    body.append("file", await shrink(file), "photo.jpg");
                    body.append("t", String(second));
                    const res = await fetch(`/api/recordings/${recordingId}/photos`, {
                      method: "POST",
                      body,
                    });
                    if (!res.ok) {
                      const { error } = (await res.json().catch(() => ({}))) as { error?: string };
                      throw new Error(error ?? "failed");
                    }
                    toast.success(t("added"));
                    close();
                    router.refresh();
                  } catch (err) {
                    const code = (err as Error).message;
                    toast.error(t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.failed"));
                  }
                })
              }
            >
              {pending ? <Loader2 className="animate-spin" /> : <ImageIcon />} {t("add")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const ROTATE: Record<number, string> = {
  3: "rotate(180deg)",
  6: "rotate(90deg)",
  8: "rotate(270deg)",
};

/** A photo on the transcript timeline: image, the AI's explanation and its minute. */
export function PhotoCard({ photo, readOnly = false }: { photo: PhotoItem; readOnly?: boolean }) {
  const t = useTranslations("recording.photos");
  const { seek } = usePlayer();
  const [pending, start] = useTransition();
  return (
    <figure className="group my-3 overflow-hidden rounded-2xl border border-sky-200/70 bg-sky-50/60 sm:flex dark:border-sky-400/15 dark:bg-sky-400/[0.05]">
      <a
        href={photo.src}
        target="_blank"
        rel="noopener"
        className="block shrink-0 bg-black/5 sm:w-56"
      >
        {/* biome-ignore lint/performance/noImgElement: authenticated same-origin image */}
        <img
          src={photo.src}
          alt={t("alt")}
          loading="lazy"
          className="max-h-56 w-full object-contain"
          style={ROTATE[photo.orientation] ? { transform: ROTATE[photo.orientation] } : undefined}
        />
      </a>
      <figcaption className="flex min-w-0 flex-1 flex-col gap-2 p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => seek(photo.t)}
            className="flex items-center gap-1.5 text-xs font-medium tabular-nums text-sky-800 hover:underline dark:text-sky-300"
          >
            <Camera className="size-3.5" aria-hidden /> {formatClock(photo.t)}
          </button>
          {!readOnly && (
            <button
              type="button"
              disabled={pending}
              onClick={() => start(() => deletePhoto(photo.id))}
              aria-label={t("delete")}
              className="rounded-md p-1 text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
        {photo.caption ? (
          <p className="text-muted-foreground">
            <Emph text={photo.caption} />
          </p>
        ) : photo.pending ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden /> {t("explaining")}
          </p>
        ) : (
          <p className="text-muted-foreground">{t("unexplained")}</p>
        )}
      </figcaption>
    </figure>
  );
}

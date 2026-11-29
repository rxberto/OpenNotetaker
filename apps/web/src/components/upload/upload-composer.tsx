"use client";

import { ArrowUp, Loader2, Plus, UploadCloud } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { enablePush, pushSupported } from "@/components/pwa/push";
import { cn } from "@/lib/utils";

type UploadResponse = { recordingId?: string; duplicate?: boolean; error?: string };

/** XHR instead of fetch: it reports upload progress. */
function upload(file: File, onProgress: (pct: number) => void) {
  return new Promise<{ status: number; body: UploadResponse }>((resolve, reject) => {
    const form = new FormData();
    form.append("file", file);
    if (file.lastModified) form.append("recordedAt", new Date(file.lastModified).toISOString());
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/recordings");
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      resolve({ status: xhr.status, body: (xhr.response ?? {}) as UploadResponse });
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(form);
  });
}

/**
 * Chat-style composer that uploads audio: click to pick a file or drop it anywhere on the
 * page. Shows real progress, then opens the recording.
 */
export function UploadComposer({ maxMb }: { maxMb: number }) {
  const t = useTranslations("upload");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [fileName, setFileName] = useState("");
  const [dragging, setDragging] = useState(false);

  const start = useCallback(
    async (file: File | undefined) => {
      if (!file || progress !== null) return;
      if (file.size > maxMb * 1024 * 1024) {
        toast.error(t("errors.too_large"));
        return;
      }
      setFileName(file.name);
      setProgress(0);
      try {
        const { status, body } = await upload(file, setProgress);
        if (status >= 200 && status < 300 && body.recordingId) {
          toast.success(body.duplicate ? t("duplicate") : t("done"));
          if (!body.duplicate && pushSupported() && Notification.permission === "default") {
            toast(t("notifyPrompt"), {
              duration: 10_000,
              action: { label: t("notifyMe"), onClick: () => void enablePush() },
            });
          }
          router.push(`/recordings/${body.recordingId}`);
          router.refresh();
          return;
        }
        const key = body.error as "too_large" | "unsupported" | "no_file" | undefined;
        toast.error(
          key && ["too_large", "unsupported", "no_file"].includes(key)
            ? t(`errors.${key}`)
            : t("errors.generic"),
        );
      } catch {
        toast.error(t("errors.generic"));
      } finally {
        setProgress(null);
        if (input.current) input.current.value = "";
      }
    },
    [maxMb, progress, router, t],
  );

  // Drop anywhere on the page.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      void start(e.dataTransfer?.files[0]);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [start]);

  const busy = progress !== null;

  return (
    <>
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className={cn(
            "group ont-card ont-lift relative flex w-full items-center gap-3 overflow-hidden rounded-full py-2 pr-2 pl-4 text-left max-md:border-[var(--glass-border)] max-md:bg-[var(--glass-bg)] max-md:backdrop-blur-xl max-md:backdrop-saturate-150",
            "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            busy && "cursor-progress",
          )}
        >
          {busy && (
            <span
              aria-hidden
              className="absolute inset-y-0 left-0 bg-foreground/[0.06] transition-[width]"
              style={{ width: `${progress}%` }}
            />
          )}
          <span className="relative flex size-7 items-center justify-center rounded-full bg-muted text-foreground transition-transform duration-300 group-hover:rotate-90">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          </span>
          <span className="relative flex-1 truncate text-muted-foreground">
            {busy ? `${t("uploading", { name: fileName })} ${progress}%` : t("composer")}
          </span>
          <span className="relative flex size-9 items-center justify-center rounded-full bg-foreground text-background transition-transform duration-300 group-hover:-translate-y-0.5">
            <ArrowUp className="size-4" aria-hidden />
          </span>
        </button>
        <p className="px-4 text-xs text-muted-foreground max-md:hidden">
          {t("composerHint", { maxMb })}
        </p>
        <input
          ref={input}
          type="file"
          accept="audio/*,video/mp4,video/quicktime,video/webm,.m4a,.mp3,.wav,.ogg,.opus,.webm,.flac,.aac"
          className="hidden"
          onChange={(e) => void start(e.target.files?.[0])}
        />
      </div>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-foreground/30 px-16 py-12">
            <UploadCloud className="size-10" aria-hidden />
            <p className="text-lg font-medium">{t("dropTitle")}</p>
          </div>
        </div>
      )}
    </>
  );
}

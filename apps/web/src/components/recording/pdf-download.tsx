"use client";

import { FileText, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

/** File name from `Content-Disposition` (RFC 5987 `filename*` first). */
function fileNameFrom(header: string | null, fallback: string) {
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header ?? "")?.[1];
  if (star) return decodeURIComponent(star);
  return /filename="([^"]+)"/i.exec(header ?? "")?.[1] ?? fallback;
}

/**
 * Downloads the recording's PDF with feedback: a full-screen "preparing your PDF" while the
 * server renders it, then the share sheet on phones (Save to Files, AirDrop, open in…) or a
 * normal download on computers. Never leaves the user wondering whether the tap worked.
 */
export function usePdfDownload(id: string) {
  const t = useTranslations("recording.pdf");
  const [busy, setBusy] = useState(false);

  const download = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/recordings/${id}/pdf`);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const name = fileNameFrom(res.headers.get("content-disposition"), "OpenNotetaker.pdf");
      const file = new File([blob], name, { type: "application/pdf" });
      const touch = window.matchMedia("(pointer: coarse)").matches;
      if (touch && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: name });
          return;
        } catch (err) {
          if ((err as Error).name === "AbortError") return; // the user closed the sheet
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      toast.error(t("error"));
    } finally {
      setBusy(false);
    }
  }, [busy, id, t]);

  const overlay =
    busy && typeof document !== "undefined"
      ? createPortal(
          <div
            role="status"
            aria-live="polite"
            className="fixed inset-0 z-[60] flex items-center justify-center bg-background/85 p-6 backdrop-blur-md"
          >
            <div className="ont-rise flex w-full max-w-xs flex-col items-center gap-4 rounded-3xl border bg-card px-6 py-7 text-center shadow-[var(--shadow-soft)]">
              <span className="relative flex size-14 items-center justify-center rounded-2xl bg-muted">
                <FileText className="size-6" aria-hidden />
                <Loader2
                  className="absolute -right-1.5 -bottom-1.5 size-6 animate-spin rounded-full bg-card p-0.5"
                  aria-hidden
                />
              </span>
              <div className="space-y-1.5">
                <p className="text-lg font-semibold">{t("preparing")}</p>
                <p className="text-sm text-muted-foreground">{t("preparingHint")}</p>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return { download, busy, overlay };
}

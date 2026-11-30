"use client";

import { useEffect, useRef } from "react";
import { useSidebar } from "@/components/ui/sidebar";
import { EDGE_PX, edgeOf, INTERACTIVE, swipeIntent } from "@/lib/edge-swipe";

/**
 * Installed app (PWA) on a phone: behave like an app, not like a web page.
 * - The iOS edge swipe ("go back to the previous page") is cancelled: a touch that starts in the
 *   outer 24 px of the screen is taken by the app (iOS only lets a page claim it on touchstart).
 *   Taps on controls at the edge still work.
 * - Our own gestures instead: swipe in from the left edge opens the menu; swipe left closes it.
 * The browser (not installed) keeps its normal gestures. Horizontal overscroll navigation
 * (Android, desktop trackpads) is disabled in CSS (globals.css, overscroll-behavior-x).
 */
export function AppGestures() {
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const open = useRef(openMobile);
  open.current = openMobile;

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone || !isMobile) return;

    let start: { x: number; y: number; edge: ReturnType<typeof edgeOf> } | null = null;

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1) {
        start = null;
        return;
      }
      const edge = edgeOf(t.clientX, window.innerWidth, EDGE_PX);
      start = { x: t.clientX, y: t.clientY, edge };
      const onControl = (e.target as Element | null)?.closest?.(INTERACTIVE);
      // Claim edge touches so iOS doesn't turn them into "back" (or "forward").
      if (edge && !onControl && e.cancelable) e.preventDefault();
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!start || !t) return;
      const intent = swipeIntent(t.clientX - start.x, t.clientY - start.y);
      if (intent === "open" && start.edge === "left" && !open.current) {
        setOpenMobile(true);
        start = null;
      } else if (intent === "close" && open.current) {
        setOpenMobile(false);
        start = null;
      }
    };
    const onEnd = () => {
      start = null;
    };

    const opts = { capture: true, passive: false } as const;
    document.addEventListener("touchstart", onStart, opts);
    document.addEventListener("touchmove", onMove, { capture: true, passive: true });
    document.addEventListener("touchend", onEnd, { capture: true, passive: true });
    document.addEventListener("touchcancel", onEnd, { capture: true, passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart, opts);
      document.removeEventListener("touchmove", onMove, { capture: true });
      document.removeEventListener("touchend", onEnd, { capture: true });
      document.removeEventListener("touchcancel", onEnd, { capture: true });
    };
  }, [isMobile, setOpenMobile]);

  return null;
}

"use client";

import { useEffect } from "react";
import { viewportGap } from "@/lib/viewport-gap";

/** Publishes `--ios-gap` (see lib/viewport-gap) so bottom-anchored UI reaches the real screen edge. */
export function ViewportFix() {
  useEffect(() => {
    const root = document.documentElement;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const update = () => {
      const gap = viewportGap({
        standalone,
        screenW: window.screen.width,
        screenH: window.screen.height,
        landscape: window.matchMedia("(orientation: landscape)").matches,
        // The layout viewport: unlike innerHeight it does not shrink with the on-screen keyboard.
        layoutH: root.clientHeight,
      });
      root.style.setProperty("--ios-gap", `${gap}px`);
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return null;
}

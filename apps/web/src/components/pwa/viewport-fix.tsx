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
    if (!standalone) return;
    // Where does `position: fixed; bottom: 0` actually land?
    const probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:fixed;left:0;bottom:0;width:0;height:0;pointer-events:none;";
    document.body.appendChild(probe);
    const update = () => {
      const gap = viewportGap({
        standalone,
        screenW: window.screen.width,
        screenH: window.screen.height,
        landscape: window.matchMedia("(orientation: landscape)").matches,
        fixedBottom: probe.getBoundingClientRect().top,
      });
      root.style.setProperty("--ios-gap", `${gap}px`);
    };
    update();
    const later = window.setTimeout(update, 400);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.clearTimeout(later);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      probe.remove();
    };
  }, []);
  return null;
}

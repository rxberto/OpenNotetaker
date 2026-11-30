"use client";

import { useEffect } from "react";
import { appHeight, viewportGap } from "@/lib/viewport-gap";

/**
 * Installed iPhone apps: iOS sometimes lays out a cold start on a viewport shorter than the
 * screen (fixed elements stop ~60pt above the bottom edge; the next launch is fine). Two
 * defences, both no-ops outside installed apps:
 * - `--app-h`: full-height overlays (side menu, backdrops) size themselves from the physical
 *   screen, which iOS always reports right, instead of from the viewport;
 * - `--ios-gap` (see lib/viewport-gap): bottom-anchored UI is pushed to the real edge. It is
 *   re-measured whenever iOS may have settled: on every frame for the first seconds, on resize,
 *   when the app comes back to the foreground and on page show.
 */
export function ViewportFix() {
  useEffect(() => {
    const root = document.documentElement;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone) return;
    const probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:fixed;left:0;bottom:0;width:0;height:0;pointer-events:none;";
    document.body.appendChild(probe);
    const update = () => {
      const screen = {
        standalone,
        screenW: window.screen.width,
        screenH: window.screen.height,
        landscape: window.matchMedia("(orientation: landscape)").matches,
      };
      const gap = viewportGap({ ...screen, fixedBottom: probe.getBoundingClientRect().top });
      root.style.setProperty("--ios-gap", `${gap}px`);
      root.style.setProperty("--app-h", appHeight(screen));
    };
    update();
    // iOS cold-start bug: the web view itself can start shorter than the screen (the bottom
    // ~60pt is not painted at all) until iOS lays it out again. Re-applying the viewport meta
    // and a no-op scroll make WebKit recompute it; tried a few times while the app starts.
    const portraitH = () =>
      window.matchMedia("(orientation: landscape)").matches
        ? Math.min(window.screen.width, window.screen.height)
        : Math.max(window.screen.width, window.screen.height);
    let nudges = 0;
    const nudge = () => {
      if (nudges >= 6 || window.innerHeight >= portraitH() - 4) return;
      nudges++;
      const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
      if (meta) {
        const content = meta.content;
        meta.content = `${content}, height=device-height`;
        requestAnimationFrame(() => {
          meta.content = content;
        });
      }
      window.scrollTo(window.scrollX, window.scrollY + 1);
      window.scrollTo(window.scrollX, Math.max(0, window.scrollY - 1));
    };
    const nudgeTimers = [0, 150, 500, 1200, 2500].map((ms) => window.setTimeout(nudge, ms));
    // iOS settles its viewport some time after a cold launch: keep checking for a few seconds.
    let frames = 0;
    let raf = 0;
    const tick = () => {
      update();
      if (++frames < 180) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onVisible = () => {
      if (document.visibilityState === "visible") update();
    };
    const events: [EventTarget, string][] = [
      [window, "resize"],
      [window, "orientationchange"],
      [window, "pageshow"],
      [window, "focus"],
      [document, "visibilitychange"],
    ];
    if (window.visualViewport) events.push([window.visualViewport, "resize"]);
    for (const [target, name] of events)
      target.addEventListener(name, name === "visibilitychange" ? onVisible : update);
    return () => {
      for (const id of nudgeTimers) window.clearTimeout(id);
      cancelAnimationFrame(raf);
      for (const [target, name] of events)
        target.removeEventListener(name, name === "visibilitychange" ? onVisible : update);
      probe.remove();
    };
  }, []);
  return null;
}

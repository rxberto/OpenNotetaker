"use client";

import { useEffect, useState } from "react";

const KEY = "ont_vpdebug";

/**
 * Viewport diagnostics for installed apps, off by default. Open any page with `?vp=1` to turn
 * it on (it stays on across cold starts, which is the point) and `?vp=0` to turn it off.
 * Shows only sizes, never content.
 */
export function ViewportDebug() {
  const [on, setOn] = useState(false);
  const [info, setInfo] = useState("");
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("vp");
      if (q === "1") localStorage.setItem(KEY, "1");
      if (q === "0") localStorage.removeItem(KEY);
      setOn(localStorage.getItem(KEY) === "1");
    } catch {
      setOn(false);
    }
  }, []);
  useEffect(() => {
    if (!on) return;
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;left:0;bottom:0;width:0;height:0;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);pointer-events:none";
    document.body.appendChild(probe);
    const started = performance.now();
    const read = () => {
      const cs = getComputedStyle(probe);
      const root = getComputedStyle(document.documentElement);
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true;
      setInfo(
        [
          `t ${Math.round((performance.now() - started) / 100) / 10}s · ${standalone ? "app" : "web"}`,
          `inner ${window.innerWidth}×${window.innerHeight}`,
          `screen ${window.screen.width}×${window.screen.height}`,
          `vv ${Math.round(window.visualViewport?.height ?? 0)} · doc ${document.documentElement.clientHeight}`,
          `fixedBottom ${Math.round(probe.getBoundingClientRect().top)}`,
          `safe ${cs.paddingTop} / ${cs.paddingBottom}`,
          `gap ${root.getPropertyValue("--ios-gap") || "-"} · app-h ${root.getPropertyValue("--app-h") || "-"}`,
        ].join("\n"),
      );
    };
    read();
    const id = window.setInterval(read, 250);
    return () => {
      window.clearInterval(id);
      probe.remove();
    };
  }, [on]);
  if (!on) return null;
  return (
    <pre className="pointer-events-none fixed top-[calc(env(safe-area-inset-top)+64px)] left-2 z-[100] rounded-lg bg-black/80 p-2 font-mono text-[10px] leading-tight text-white">
      {info}
    </pre>
  );
}

"use client";

import { SquarePen } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";

const round =
  "pointer-events-auto ont-glass ont-press flex size-11 items-center justify-center rounded-full text-foreground shadow-[var(--shadow-soft)]";

/**
 * Desktop: a small sidebar toggle. Mobile: ChatGPT-style floating round buttons
 * (menu on the left, new recording on the right) that respect the notch/safe area.
 */
export function TopBar() {
  const t = useTranslations("nav");
  const { toggleSidebar } = useSidebar();
  return (
    <>
      <header className="hidden h-14 shrink-0 items-center gap-2 px-4 md:flex">
        <SidebarTrigger className="-ml-1 text-muted-foreground" />
      </header>
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 z-20 h-[calc(env(safe-area-inset-top)+20px)] bg-(--glass-bg) mask-b-from-55% backdrop-blur-xl backdrop-saturate-150 md:hidden"
      />
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 pt-[calc(env(safe-area-inset-top)+10px)] md:hidden">
        <button type="button" onClick={toggleSidebar} aria-label={t("menu")} className={round}>
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M4 9h16M4 15h10" />
          </svg>
        </button>
        <Link href="/" aria-label={t("newRecording")} className={round}>
          <SquarePen className="size-5" />
        </Link>
      </div>
      <div aria-hidden className="h-[calc(env(safe-area-inset-top)+68px)] shrink-0 md:hidden" />
    </>
  );
}

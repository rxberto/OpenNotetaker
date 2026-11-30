"use client";

import { Bell, KeyRound, Plug, Share2, ShieldCheck, UserRound } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

export const SETTINGS_TABS = [
  "profile",
  "connections",
  "alerts",
  "sharing",
  "api",
  "admin",
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

const ICONS: Record<SettingsTab, typeof Bell> = {
  profile: UserRound,
  connections: Plug,
  alerts: Bell,
  sharing: Share2,
  api: KeyRound,
  admin: ShieldCheck,
};

/** Old anchors and deep links (OAuth returns, home cards) → the section that holds them. */
const ALIASES: Record<string, SettingsTab> = {
  sources: "connections",
  plaud: "connections",
  drive: "connections",
  gcal: "connections",
  google: "connections",
  calendar: "alerts",
  notifications: "alerts",
  ingest: "api",
  shares: "sharing",
  backups: "admin",
  providers: "admin",
};

const resolve = (v: string | null | undefined, allowed: SettingsTab[]): SettingsTab | null => {
  if (!v) return null;
  const tab = (SETTINGS_TABS as readonly string[]).includes(v) ? (v as SettingsTab) : ALIASES[v];
  return tab && allowed.includes(tab) ? tab : null;
};

/**
 * Settings as an app, not a long page: a sticky section menu on desktop, glass pill tabs on mobile,
 * one section on screen at a time. Every panel stays mounted (forms keep their state) and the
 * active one animates in. `?tab=` and legacy `#anchors` both select a section.
 */
export function SettingsShell({ panels }: { panels: Partial<Record<SettingsTab, ReactNode>> }) {
  const t = useTranslations("settings.nav");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const available = SETTINGS_TABS.filter((k) => panels[k]).join(",");
  const tabs = useMemo(() => available.split(",") as SettingsTab[], [available]);
  const [active, setActive] = useState<SettingsTab>(
    () => resolve(params.get("tab"), tabs) ?? tabs[0] ?? "profile",
  );

  // Legacy anchors (#drive, #backups…) after OAuth returns and old links.
  useEffect(() => {
    const fromHash = resolve(window.location.hash.slice(1), tabs);
    if (fromHash) setActive(fromHash);
    const fromQuery = resolve(params.get("tab"), tabs);
    if (fromQuery) setActive(fromQuery);
  }, [params, tabs]);

  const select = useCallback(
    (tab: SettingsTab) => {
      setActive(tab);
      router.replace(`${pathname}?tab=${tab}`, { scroll: false });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [pathname, router],
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
      {/* Wide screens: sticky section menu */}
      <nav aria-label={t("label")} className="max-lg:hidden">
        <ul className="sticky top-6 space-y-1">
          {tabs.map((tab) => {
            const Icon = ICONS[tab];
            const on = tab === active;
            return (
              <li key={tab}>
                <button
                  type="button"
                  onClick={() => select(tab)}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-all duration-200",
                    on
                      ? "bg-foreground/[0.06] font-medium text-foreground"
                      : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-1/2 left-0 h-5 w-[3px] -translate-y-1/2 rounded-full bg-foreground transition-all duration-300",
                      on ? "opacity-100" : "scale-y-0 opacity-0",
                    )}
                  />
                  <Icon className="size-4 transition-transform duration-300 group-hover:scale-110" />
                  {t(tab)}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Phones and tablets: glass pill tabs, sticky under the floating buttons */}
      <nav
        aria-label={t("label")}
        className="sticky top-[calc(env(safe-area-inset-top)+64px)] z-20 -mx-4 px-4 md:top-4 lg:hidden"
      >
        <ul className="ont-glass flex gap-1 overflow-x-auto rounded-full p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {tabs.map((tab) => {
            const Icon = ICONS[tab];
            const on = tab === active;
            return (
              <li key={tab} className="shrink-0">
                <button
                  type="button"
                  onClick={() => select(tab)}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "ont-press flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm whitespace-nowrap transition-colors duration-200",
                    on ? "bg-foreground text-background" : "text-muted-foreground",
                  )}
                >
                  <Icon className="size-4" />
                  {t(tab)}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="min-w-0">
        {tabs.map((tab) => (
          <section
            key={tab}
            hidden={tab !== active}
            aria-label={t(tab)}
            className={tab === active ? "ont-rise space-y-6" : undefined}
          >
            <header className="space-y-1 max-lg:hidden">
              <h2 className="text-xl font-semibold tracking-tight">{t(tab)}</h2>
              <p className="text-sm text-muted-foreground">{t(`${tab}Hint`)}</p>
            </header>
            {panels[tab]}
          </section>
        ))}
      </div>
    </div>
  );
}

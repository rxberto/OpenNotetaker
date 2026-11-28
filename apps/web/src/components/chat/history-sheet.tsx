"use client";

import { History, MessagesSquare, Search, SquarePen } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export type HistoryItem = { id: string; title: string; when: string };

/** Conversation history in a right-hand drawer, with search (Avialo-style). */
export function HistorySheet({
  items,
  activeId,
}: {
  items: HistoryItem[];
  activeId: string | null;
}) {
  const t = useTranslations("chat.historyPanel");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const visible = q ? items.filter((i) => i.title.toLowerCase().includes(q)) : items;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <button
            type="button"
            className="flex h-9 items-center gap-2 rounded-full px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          />
        }
      >
        <History className="size-4" />
        <span className="max-md:sr-only">{t("open")}</span>
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b">
          <SheetTitle>{t("title")}</SheetTitle>
        </SheetHeader>
        <div className="space-y-2 p-4">
          <Link
            href="/chat"
            onClick={() => setOpen(false)}
            className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-muted"
          >
            <SquarePen className="size-4" /> {t("new")}
          </Link>
          <label className="flex h-11 items-center gap-2 rounded-xl border bg-background px-3">
            <Search className="size-4 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("search")}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>
        </div>
        <div className="flex-1 overflow-y-auto px-2 pb-6">
          {visible.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-6 pt-16 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-muted">
                <MessagesSquare className="size-5 text-muted-foreground" />
              </span>
              <p className="font-medium">{q ? t("noResults") : t("empty")}</p>
              {!q && <p className="text-sm text-muted-foreground">{t("emptyHint")}</p>}
            </div>
          ) : (
            <ul className="space-y-0.5">
              {visible.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/chat/${c.id}`}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "block rounded-xl px-3 py-2.5 transition-colors hover:bg-muted",
                      c.id === activeId && "bg-muted",
                    )}
                  >
                    <span className="block truncate text-sm">{c.title}</span>
                    <span className="block text-xs text-muted-foreground">{c.when}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

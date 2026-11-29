"use client";

import { Loader2, MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteRecording, pinRecording, renameRecording } from "@/app/(app)/actions";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenuAction, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

export interface RecentEntry {
  id: string;
  title: string | null;
  processing: boolean;
  pinned: boolean;
}

/**
 * A recording in "Recent", ChatGPT-style: on hover a pin and a "…" menu (rename in place,
 * pin/unpin, delete with confirmation). On phones (no hover) the actions are always visible.
 */
export function RecentItem({
  entry,
  active,
  onNavigate,
  className,
}: {
  entry: RecentEntry;
  active: boolean;
  onNavigate: () => void;
  className?: string;
}) {
  const t = useTranslations("nav.recentActions");
  const tn = useTranslations("nav");
  const [renaming, setRenaming] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [title, setTitle] = useState(entry.title ?? "");
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renaming) input.current?.select();
  }, [renaming]);

  const save = () => {
    const next = title.trim();
    setRenaming(false);
    if (!next || next === entry.title) {
      setTitle(entry.title ?? "");
      return;
    }
    start(() => renameRecording(entry.id, next));
  };

  if (renaming) {
    return (
      <SidebarMenuItem>
        <input
          ref={input}
          value={title}
          maxLength={120}
          aria-label={t("rename")}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") {
              setTitle(entry.title ?? "");
              setRenaming(false);
            }
          }}
          className="h-8 w-full rounded-lg border border-sidebar-ring bg-background px-2 text-sm outline-none max-md:h-11 max-md:text-[17px]"
        />
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        className={cn("pr-14", className)}
        render={<Link href={`/recordings/${entry.id}`} onClick={onNavigate} />}
      >
        <span className="truncate">{entry.title ?? tn("untitled")}</span>
        {(entry.processing || pending) && (
          <Loader2 className="ml-auto size-3 shrink-0 animate-spin text-muted-foreground" />
        )}
      </SidebarMenuButton>
      <SidebarMenuAction
        showOnHover={!entry.pinned}
        aria-label={entry.pinned ? t("unpin") : t("pin")}
        title={entry.pinned ? t("unpin") : t("pin")}
        className="right-7 max-md:top-3"
        onClick={() => start(() => pinRecording(entry.id, !entry.pinned))}
      >
        <Pin className={cn(entry.pinned && "fill-current")} />
      </SidebarMenuAction>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<SidebarMenuAction showOnHover aria-label={t("more")} className="max-md:top-3" />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start" className="w-44">
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <Pencil /> {t("rename")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => start(() => pinRecording(entry.id, !entry.pinned))}>
            {entry.pinned ? <PinOff /> : <Pin />} {entry.pinned ? t("unpin") : t("pin")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>
            <Trash2 /> {t("delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteDescription", { title: entry.title ?? tn("untitled") })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={() => start(() => deleteRecording(entry.id))}
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarMenuItem>
  );
}

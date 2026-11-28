"use client";

import {
  ChevronsUpDown,
  FileAudio,
  ListChecks,
  Loader2,
  LogOut,
  MessageSquare,
  Search,
  Settings,
  SquarePen,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { signOutAction } from "@/app/actions";
import { BrandMark } from "@/components/brand-mark";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";

type NavItem = {
  key: "recordings" | "tasks" | "chat" | "search";
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Not built yet: shown disabled with a "soon" badge. */
  soon?: boolean;
};

const NAV: NavItem[] = [
  { key: "recordings", href: "/", icon: FileAudio },
  { key: "tasks", href: "/tasks", icon: ListChecks, soon: true },
  { key: "chat", href: "/chat", icon: MessageSquare, soon: true },
  { key: "search", href: "/search", icon: Search, soon: true },
];

export function AppSidebar({
  user,
  recent,
}: {
  user: { name: string | null; email: string | null; initials: string };
  recent: { id: string; title: string | null; processing: boolean }[];
}) {
  const t = useTranslations("nav");
  const pathname = usePathname();

  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link href="/" />} tooltip="OpenNotetaker">
              <BrandMark />
              <span className="truncate text-base font-semibold">OpenNotetaker</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={t("newRecording")}
              className="border bg-sidebar-accent/40"
              render={<Link href="/" />}
            >
              <SquarePen />
              <span>{t("newRecording")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {NAV.map(({ key, href, icon: Icon, soon }) => (
              <SidebarMenuItem key={key}>
                {soon ? (
                  <SidebarMenuButton disabled tooltip={t(key)}>
                    <Icon />
                    <span>{t(key)}</span>
                    <Badge variant="outline" className="ml-auto text-muted-foreground">
                      {t("soon")}
                    </Badge>
                  </SidebarMenuButton>
                ) : (
                  <SidebarMenuButton
                    isActive={pathname === href}
                    tooltip={t(key)}
                    render={<Link href={href} />}
                  >
                    <Icon />
                    <span>{t(key)}</span>
                  </SidebarMenuButton>
                )}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup className="group-data-[collapsible=icon]:hidden">
          <SidebarGroupLabel>{t("recent")}</SidebarGroupLabel>
          {recent.length === 0 ? (
            <p className="px-2 py-1 text-sm text-muted-foreground">{t("noRecent")}</p>
          ) : (
            <SidebarMenu>
              {recent.map((r) => (
                <SidebarMenuItem key={r.id}>
                  <SidebarMenuButton
                    isActive={pathname === `/recordings/${r.id}`}
                    render={<Link href={`/recordings/${r.id}`} />}
                  >
                    <span className="truncate">{r.title ?? t("untitled")}</span>
                    {r.processing && (
                      <Loader2 className="ml-auto size-3 animate-spin text-muted-foreground" />
                    )}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          )}
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />
                }
              >
                <Avatar className="size-8">
                  <AvatarFallback className="text-xs">{user.initials}</AvatarFallback>
                </Avatar>
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-medium">{user.name ?? user.email}</span>
                  <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                </span>
                <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-56">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem render={<Link href="/settings" />}>
                  <Settings />
                  {t("settings")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void signOutAction()}>
                  <LogOut />
                  {t("signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

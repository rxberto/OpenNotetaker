import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppSidebar } from "@/components/app-sidebar";
import { GoogleCalendarProvider } from "@/components/calendar/google-calendar-context";
import { GlobalPlayerProvider } from "@/components/player/global-player";
import { MiniPlayer } from "@/components/player/mini-player";
import { AppGestures } from "@/components/pwa/app-gestures";
import { SearchShortcut } from "@/components/search/search-shortcut";
import { TopBar } from "@/components/top-bar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { initials } from "@/lib/greeting";
import { googleServices } from "@/lib/server/google";
import { listCalendarLinks } from "@/lib/server/google-calendar";
import { ACTIVE_STATUSES, getUserSettings, listRecordings } from "@/lib/server/recordings";

export const dynamic = "force-dynamic";

/** Every page in this group requires a signed-in, allow-listed user. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  // Guests (signed in only to open something shared with them) never see the app.
  if (!session.user.id) redirect("/shared");
  const { name = null, email = null } = session.user;
  const userId = session.user.id;
  const settings = await getUserSettings(userId);
  if (!settings?.onboardedAt) redirect("/welcome");
  const [recent, google, calLinks] = await Promise.all([
    listRecordings(userId, 12),
    googleServices(userId),
    listCalendarLinks(userId),
  ]);
  const calendarConnected = !!google?.calendar && google.status === "active";

  return (
    <GlobalPlayerProvider>
      <GoogleCalendarProvider connected={calendarConnected} links={calLinks}>
        <SidebarProvider>
          <AppSidebar
            user={{ name, email, initials: initials(name, email) }}
            recent={recent.map((r) => ({
              id: r.id,
              title: r.title,
              processing: ACTIVE_STATUSES.includes(r.status),
              pinned: r.pinned,
            }))}
          />
          <SidebarInset>
            <TopBar />
            {children}
          </SidebarInset>
          <MiniPlayer />
          <AppGestures />
          <SearchShortcut />
          <Toaster position="top-center" />
        </SidebarProvider>
      </GoogleCalendarProvider>
    </GlobalPlayerProvider>
  );
}

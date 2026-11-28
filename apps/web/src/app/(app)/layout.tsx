import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { initials } from "@/lib/greeting";
import { ACTIVE_STATUSES, listRecordings } from "@/lib/server/recordings";

export const dynamic = "force-dynamic";

/** Every page in this group requires a signed-in, allow-listed user. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { name = null, email = null } = session.user;
  const recent = session.user.id ? await listRecordings(session.user.id, 12) : [];

  return (
    <SidebarProvider>
      <AppSidebar
        user={{ name, email, initials: initials(name, email) }}
        recent={recent.map((r) => ({
          id: r.id,
          title: r.title,
          processing: ACTIVE_STATUSES.includes(r.status),
        }))}
      />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 px-4">
          <SidebarTrigger className="-ml-1 text-muted-foreground" />
        </header>
        {children}
      </SidebarInset>
      <Toaster position="top-center" />
    </SidebarProvider>
  );
}

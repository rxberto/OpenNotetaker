import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { initials } from "@/lib/greeting";

export const dynamic = "force-dynamic";

/** Every page in this group requires a signed-in, allow-listed user. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { name = null, email = null } = session.user;

  return (
    <SidebarProvider>
      <AppSidebar user={{ name, email, initials: initials(name, email) }} />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 px-4">
          <SidebarTrigger className="-ml-1 text-muted-foreground" />
        </header>
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}

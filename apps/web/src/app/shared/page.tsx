import { loadWebEnv } from "@opennotetaker/config";
import { ChevronRight, Inbox } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { auth, signOut } from "@/auth";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatDuration } from "@/lib/format";
import { getIntlLocale } from "@/lib/server/locale";
import { sharedWithEmail } from "@/lib/server/sharing";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "OpenNotetaker", robots: { index: false } };

/** "Shared with me": where guests land after signing in (they never see the app itself). */
export default async function SharedWithMePage() {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) redirect("/login");
  const t = await getTranslations("shared");
  const items = await sharedWithEmail(email);
  const tz = loadWebEnv().DEFAULT_TIMEZONE;
  const lc = await getIntlLocale();

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8 sm:px-8">
      <header className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <BrandMark className="size-7 rounded-lg [&_svg]:size-3.5" />
          <span className="text-sm font-medium">OpenNotetaker</span>
        </span>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/login" });
          }}
        >
          <Button type="submit" variant="ghost" size="sm" className="rounded-full">
            {t("signOut")}
          </Button>
        </form>
      </header>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("withMe")}</h1>
        <p className="text-sm text-muted-foreground">{t("withMeHint", { email })}</p>
      </div>
      {items.length === 0 ? (
        <div className="ont-card flex flex-col items-center gap-2 rounded-2xl p-10 text-center">
          <Inbox className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t("withMeEmpty")}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((r) => (
            <li key={r.url}>
              <Link
                href={r.url}
                className="ont-card flex items-center gap-3 rounded-2xl p-4 transition-colors hover:bg-muted/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.title ?? t("untitled")}</p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      r.owner ? t("byOwner", { name: r.owner }) : null,
                      r.recordedAt ? formatDateTime(r.recordedAt, tz, lc) : null,
                      r.durationS ? formatDuration(r.durationS) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

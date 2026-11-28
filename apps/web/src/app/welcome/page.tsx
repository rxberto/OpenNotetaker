import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { skipOnboarding } from "@/app/(app)/actions";
import { BrandMark } from "@/components/brand-mark";
import { ProfileForm } from "@/components/profile/profile-form";
import { getUserSettings } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** First-run: 20 seconds to tell OpenNotetaker who you are, so every analysis fits you. */
export default async function WelcomePage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const settings = await getUserSettings(userId);
  const t = await getTranslations("profile");

  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-10 sm:py-16">
      <div className="space-y-4">
        <BrandMark className="size-12 rounded-2xl [&_svg]:size-6" />
        <div className="space-y-1.5">
          <h1 className="text-3xl font-semibold tracking-tight">{t("welcomeTitle")}</h1>
          <p className="text-muted-foreground">{t("welcomeSubtitle")}</p>
        </div>
      </div>
      <ProfileForm
        mode="onboarding"
        initial={{
          persona: (settings?.persona as never) ?? null,
          useCases: settings?.useCases ?? [],
          contextProfile: settings?.contextProfile ?? "",
          glossary: settings?.glossary ?? [],
          analysisLanguage: settings?.analysisLanguage ?? "es",
        }}
      />
      <form action={skipOnboarding}>
        <button type="submit" className="text-sm text-muted-foreground hover:underline">
          {t("skip")}
        </button>
      </form>
    </main>
  );
}

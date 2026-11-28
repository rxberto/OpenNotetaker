import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { IngestTokens } from "@/components/settings/ingest-tokens";
import { listIngestTokens } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const t = await getTranslations("settings");
  const tokens = await listIngestTokens(userId);
  const h = await headers();
  const origin =
    process.env.AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pt-6 pb-16 sm:pt-12">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <IngestTokens
        origin={origin}
        tokens={tokens.map((tk) => ({
          id: tk.id,
          label: tk.label,
          lastUsedAt: tk.lastUsedAt?.toISOString() ?? null,
          revokedAt: tk.revokedAt?.toISOString() ?? null,
        }))}
      />
    </div>
  );
}

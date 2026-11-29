import { loadBaseEnv } from "@opennotetaker/config";
import { ENV_KEY_FOR, schema } from "@opennotetaker/db";
import { desc, eq } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { auth } from "@/auth";
import { BillingCard } from "@/components/settings/billing-card";
import { ProvidersForm } from "@/components/settings/providers-form";
import { getDb } from "@/lib/db";
import { isAdmin, isRecentAuth, STEP_UP_WINDOW_MS } from "@/lib/server/admin";

export const dynamic = "force-dynamic";

const KEY_PROVIDERS = ["anthropic", "mistral", "elevenlabs"] as const;

export default async function ProvidersPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");
  const t = await getTranslations("providers");
  if (!(await isAdmin(userId))) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-16 sm:pt-12">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="mt-4 text-muted-foreground">{t("adminOnly")}</p>
      </div>
    );
  }

  loadBaseEnv(); // fail fast if the master key is missing
  const db = getDb();
  const [settings, creds, audit, billing] = await Promise.all([
    db.query.aiSettings.findFirst({ where: eq(schema.aiSettings.id, 1) }),
    db.query.providerCredentials.findMany({
      columns: {
        provider: true,
        hint: true,
        updatedAt: true,
        lastVerifiedAt: true,
        lastVerifiedOk: true,
      },
    }),
    db
      .select({
        action: schema.auditLog.action,
        target: schema.auditLog.target,
        at: schema.auditLog.createdAt,
        email: schema.users.email,
      })
      .from(schema.auditLog)
      .leftJoin(schema.users, eq(schema.users.id, schema.auditLog.userId))
      .orderBy(desc(schema.auditLog.createdAt))
      .limit(15),
    db.query.billingSources.findFirst({ where: eq(schema.billingSources.provider, "anthropic") }),
  ]);

  const keys = Object.fromEntries(
    KEY_PROVIDERS.map((p) => {
      const c = creds.find((x) => x.provider === p);
      return [
        p,
        {
          envManaged: !!process.env[ENV_KEY_FOR[p]],
          hint: c?.hint ?? null,
          updatedAt: c?.updatedAt.toISOString() ?? null,
          verified: c?.lastVerifiedOk ?? null,
        },
      ];
    }),
  ) as Record<
    (typeof KEY_PROVIDERS)[number],
    { envManaged: boolean; hint: string | null; updatedAt: string | null; verified: boolean | null }
  >;

  const recent = isRecentAuth(session.authTime);
  const recentAuthUntil = recent && session.authTime ? session.authTime + STEP_UP_WINDOW_MS : null;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 pt-6 pb-16 sm:pt-12">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>
      <p className="flex items-start gap-2 ont-card rounded-2xl p-4 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        {t("securityNote")}
      </p>
      <ProvidersForm
        recentAuthUntil={recentAuthUntil}
        initial={{
          llmProvider: "anthropic",
          llmModel: settings?.llmModel ?? "claude-sonnet-5-5",
          transcriptionProvider:
            (settings?.transcriptionProvider as "mistral" | "elevenlabs") ?? "mistral",
          transcriptionModel: settings?.transcriptionModel ?? "voxtral-small-transcribe-3",
          monthlyBudgetEur: settings?.monthlyBudgetEur ?? null,
          transcriptionMode: settings?.transcriptionMode === "hybrid" ? "hybrid" : "single",
        }}
        keys={keys}
        audit={audit.map((a) => ({
          action: a.action,
          target: a.target,
          at: a.at.toISOString(),
          email: a.email,
        }))}
      />
      <BillingCard
        canEdit={recentAuthUntil !== null && recentAuthUntil > Date.now()}
        state={
          billing
            ? {
                hint: billing.hint,
                apiKeyName: billing.apiKeyName,
                lastSyncAt: billing.lastSyncAt?.toISOString() ?? null,
                lastSyncOk: billing.lastSyncOk,
                lastError: billing.lastError,
                dataRefreshedAt: billing.dataRefreshedAt?.toISOString() ?? null,
              }
            : null
        }
      />
    </div>
  );
}

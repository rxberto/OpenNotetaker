import { loadWebEnv } from "@opennotetaker/config";
import { ChevronRight, Sparkles } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LanguagePicker } from "@/components/language-picker";
import { ProfileForm } from "@/components/profile/profile-form";
import { BackupSettings } from "@/components/settings/backup-settings";
import { CalendarFeed } from "@/components/settings/calendar-feed";
import { DriveArchive } from "@/components/settings/drive-archive";
import { GoogleServiceCard } from "@/components/settings/google-service-card";
import { IngestTokens } from "@/components/settings/ingest-tokens";
import { NotificationsSettings } from "@/components/settings/notifications";
import { PlaudConnect } from "@/components/settings/plaud-connect";
import { SettingsShell } from "@/components/settings/settings-shell";
import { SharesCard } from "@/components/settings/shares-card";
import { VoiceCard } from "@/components/settings/voice-card";
import { formatBytes, formatDateTime } from "@/lib/format";
import { isAdmin } from "@/lib/server/admin";
import { getBackupToDrive, listBackupRuns } from "@/lib/server/backups";
import { hasCalendarFeed } from "@/lib/server/calendar";
import { getDriveStatus, googleServices } from "@/lib/server/google";
import { listCalendarLinks } from "@/lib/server/google-calendar";
import { getIntlLocale } from "@/lib/server/locale";
import { getPlaudStatus } from "@/lib/server/plaud";
import { getUserSettings, listIngestTokens } from "@/lib/server/recordings";
import { currentUserId } from "@/lib/server/session";
import { listOwnerShares } from "@/lib/server/sharing";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  const t = await getTranslations("settings");
  const [tokens, settings, admin, plaud, calendarFeed, drive, google, calLinks, shares] =
    await Promise.all([
      listIngestTokens(userId),
      getUserSettings(userId),
      isAdmin(userId),
      getPlaudStatus(userId),
      hasCalendarFeed(userId),
      getDriveStatus(userId),
      googleServices(userId),
      listCalendarLinks(userId),
      listOwnerShares(userId),
    ]);
  const [backupRuns, backupToDrive] = admin
    ? await Promise.all([listBackupRuns(), getBackupToDrive(userId)])
    : [[], false];
  const h = await headers();
  const tz = loadWebEnv().DEFAULT_TIMEZONE;
  const lc = await getIntlLocale();
  const origin =
    process.env.AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-4 pt-6 pb-16 sm:pt-12">
      <h1 className="text-3xl font-semibold tracking-tight">{t("title")}</h1>
      <SettingsShell
        panels={{
          profile: (
            <>
              <section className="ont-card flex flex-wrap items-center gap-4 rounded-2xl p-5 max-sm:flex-col max-sm:items-stretch">
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-medium">{t("language.title")}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{t("language.description")}</p>
                </div>
                <LanguagePicker
                  className="max-sm:w-full"
                  label={t("language.title")}
                  value={
                    settings?.locale === "en" || settings?.locale === "es"
                      ? settings.locale
                      : "auto"
                  }
                />
              </section>
              <section className="ont-card space-y-4 rounded-2xl p-5">
                <div>
                  <h2 className="text-lg font-medium">{t("profileTitle")}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{t("profileDescription")}</p>
                </div>
                <ProfileForm
                  mode="settings"
                  initial={{
                    persona: (settings?.persona as never) ?? null,
                    useCases: settings?.useCases ?? [],
                    contextProfile: settings?.contextProfile ?? "",
                    glossary: settings?.glossary ?? [],
                    analysisLanguage: settings?.analysisLanguage ?? "es",
                  }}
                />
              </section>
              <VoiceCard enrolledAt={settings?.voiceprintAt?.toISOString() ?? null} />
            </>
          ),
          connections: (
            <>
              <PlaudConnect
                autoProcess={settings?.autoProcessPlaud ?? true}
                state={
                  plaud
                    ? {
                        status: plaud.status as "active" | "reauth" | "error",
                        lastSync: plaud.lastSyncAt
                          ? formatDateTime(plaud.lastSyncAt, tz, lc)
                          : null,
                      }
                    : null
                }
              />
              <GoogleServiceCard
                service="drive"
                state={
                  drive
                    ? {
                        status: drive.status,
                        summary: drive.lastSyncAt
                          ? t("drive.lastArchive", {
                              when: formatDateTime(drive.lastSyncAt, tz, lc),
                            })
                          : t("drive.neverArchived"),
                      }
                    : null
                }
              >
                {drive && (
                  <DriveArchive
                    enabled={drive.archiveToDrive}
                    archived={drive.archived}
                    pending={drive.pending}
                    disabled={drive.status === "reauth"}
                  />
                )}
              </GoogleServiceCard>
              <GoogleServiceCard
                service="calendar"
                state={
                  google.calendar && google.status
                    ? {
                        status: google.status,
                        summary: t("gcal.added", { count: Object.keys(calLinks).length }),
                      }
                    : null
                }
              >
                <p className="rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
                  {t("gcal.how")}
                </p>
              </GoogleServiceCard>
            </>
          ),
          alerts: (
            <>
              <NotificationsSettings notifyOnDone={settings?.notifyOnDone ?? true} />
              <CalendarFeed active={calendarFeed} />
            </>
          ),
          sharing: (
            <SharesCard
              initial={shares.map((x) => ({
                recordingId: x.recordingId,
                title: x.title,
                access: x.access,
                expiresAt: x.expiresAt?.toISOString() ?? null,
                people: x.people,
                views: x.views,
                lastView: x.lastView?.toISOString() ?? null,
              }))}
            />
          ),
          api: (
            <div className="space-y-6">
              {(["ingest", "mcp"] as const).map((scope) => (
                <IngestTokens
                  key={scope}
                  scope={scope}
                  origin={origin}
                  tokens={tokens
                    .filter((tk) => tk.scope === scope)
                    .map((tk) => ({
                      id: tk.id,
                      label: tk.label,
                      // Formatted on the server in the user's time zone (no hydration mismatch).
                      lastUsedAt: tk.lastUsedAt ? formatDateTime(tk.lastUsedAt, tz, lc) : null,
                      revokedAt: tk.revokedAt?.toISOString() ?? null,
                    }))}
                />
              ))}
            </div>
          ),
          ...(admin
            ? {
                admin: (
                  <>
                    <Link
                      href="/settings/providers"
                      className="group ont-card ont-lift flex items-center gap-3 rounded-2xl p-5"
                    >
                      <Sparkles className="size-5" />
                      <span className="flex-1">
                        <span className="block font-medium">{t("providersLink.title")}</span>
                        <span className="block text-sm text-muted-foreground">
                          {t("providersLink.description")}
                        </span>
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground transition-transform duration-300 group-hover:translate-x-1" />
                    </Link>
                    <BackupSettings
                      toDrive={backupToDrive}
                      driveConnected={drive?.status === "active"}
                      runs={backupRuns.map((r) => ({
                        id: r.id,
                        name: r.name,
                        status: r.status,
                        size: r.bytes ? formatBytes(r.bytes, lc) : null,
                        drive: r.drive,
                        when: formatDateTime(r.finishedAt, tz, lc),
                      }))}
                    />
                  </>
                ),
              }
            : {}),
        }}
      />
    </div>
  );
}

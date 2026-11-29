import { schema } from "@opennotetaker/db";
import type { UiLocale } from "@opennotetaker/report/format";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { isLocale, negotiateLocale } from "@/lib/locale";

export const DEFAULT_LOCALE: UiLocale = "es";
/** Set by the language picker before sign-in too (login page), read on every request. */
export const LOCALE_COOKIE = "ont_locale";

/** Saved preference (signed in) → cookie → browser language → default. */
async function resolveLocale(): Promise<UiLocale> {
  const session = await auth().catch(() => null);
  const userId = session?.user?.id;
  if (userId) {
    const row = await getDb()
      .query.userSettings.findFirst({
        where: eq(schema.userSettings.userId, userId),
        columns: { locale: true },
      })
      .catch(() => null);
    if (isLocale(row?.locale)) return row.locale;
  }
  const cookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(cookie)) return cookie;
  return negotiateLocale((await headers()).get("accept-language")) ?? DEFAULT_LOCALE;
}

export default getRequestConfig(async () => {
  const locale = await resolveLocale();
  return {
    locale,
    timeZone: process.env.DEFAULT_TIMEZONE ?? "Europe/Madrid",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});

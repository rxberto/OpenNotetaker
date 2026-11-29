"use server";

import { schema } from "@opennotetaker/db";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { auth, signOut } from "@/auth";
import { getDb } from "@/lib/db";
import { isLocale } from "@/lib/locale";

const LOCALE_COOKIE = "ont_locale";

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

/** UI language: "es" | "en", or "auto" (follow the browser). Saved per user and in a cookie. */
export async function setLocaleAction(choice: string) {
  const locale = isLocale(choice) ? choice : null;
  const jar = await cookies();
  if (locale) {
    jar.set(LOCALE_COOKIE, locale, {
      maxAge: 365 * 24 * 3600,
      sameSite: "lax",
      path: "/",
      httpOnly: true,
    });
  } else jar.delete(LOCALE_COOKIE);
  const userId = (await auth())?.user?.id;
  if (userId) {
    await getDb()
      .insert(schema.userSettings)
      .values({ userId, locale })
      .onConflictDoUpdate({ target: schema.userSettings.userId, set: { locale } });
  }
  revalidatePath("/", "layout");
}

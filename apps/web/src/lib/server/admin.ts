import "server-only";
import { loadWebEnv } from "@opennotetaker/config";
import { schema } from "@opennotetaker/db";
import { asc, eq, inArray } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";

/** Sensitive settings (API keys) require a Google sign-in in the last 10 minutes. */
export const STEP_UP_WINDOW_MS = 10 * 60 * 1000;

export function isRecentAuth(authTime: number | undefined, now = Date.now()) {
  return (
    typeof authTime === "number" && now - authTime < STEP_UP_WINDOW_MS && authTime <= now + 60_000
  );
}

/** Admins: ADMIN_EMAILS, or (if unset) the first user who ever signed in. */
export async function isAdmin(userId: string): Promise<boolean> {
  const db = getDb();
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, userId),
    columns: { email: true },
  });
  if (!user) return false;
  const admins = loadWebEnv().ADMIN_EMAILS;
  if (admins?.length) return admins.includes(user.email.toLowerCase());
  const first = await db.query.users.findFirst({
    orderBy: asc(schema.users.createdAt),
    columns: { id: true },
  });
  return first?.id === userId;
}

export class AdminError extends Error {
  constructor(readonly code: "unauthorized" | "forbidden" | "reauth") {
    super(code);
    this.name = "AdminError";
  }
}

/** Throws unless the caller is an admin (and, if `stepUp`, signed in recently). */
export async function requireAdmin(opts: { stepUp?: boolean } = {}) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new AdminError("unauthorized");
  if (!(await isAdmin(userId))) throw new AdminError("forbidden");
  if (opts.stepUp && !isRecentAuth(session.authTime)) throw new AdminError("reauth");
  return { userId, authTime: session.authTime };
}

/** User ids of every admin (for security alerts). */
export async function adminUserIds(): Promise<string[]> {
  const db = getDb();
  const admins = loadWebEnv().ADMIN_EMAILS;
  if (admins?.length) {
    const rows = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(inArray(schema.users.email, admins));
    return rows.map((r) => r.id);
  }
  const first = await db.query.users.findFirst({
    orderBy: asc(schema.users.createdAt),
    columns: { id: true },
  });
  return first ? [first.id] : [];
}

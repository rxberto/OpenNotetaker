import { type Db, schema } from "@opennotetaker/db";
import { asc, inArray } from "drizzle-orm";

/** Same rule as the web: ADMIN_EMAILS, or the first user who ever signed in. */
export async function adminUserIds(db: Db, adminEmails = process.env.ADMIN_EMAILS ?? "") {
  const emails = adminEmails
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (emails.length) {
    const rows = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(inArray(schema.users.email, emails));
    return rows.map((r) => r.id);
  }
  const first = await db.query.users.findFirst({
    orderBy: asc(schema.users.createdAt),
    columns: { id: true },
  });
  return first ? [first.id] : [];
}

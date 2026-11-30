"use server";

import { schema } from "@opennotetaker/db";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { currentUserId } from "@/lib/server/session";
import {
  ensureShare,
  type OwnerShareState,
  ownerShareState,
  rotatedLink,
} from "@/lib/server/sharing";
import { normalizeParts, SHARE_PARTS, shareEmail } from "@/lib/sharing";

const uuid = z.uuid();
const MAX_PEOPLE = 50;

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : undefined;
}

async function owner(recordingId: string) {
  const userId = await currentUserId();
  if (!userId || !uuid.safeParse(recordingId).success) return null;
  return userId;
}

async function audit(userId: string, action: string, recordingId: string) {
  await getDb().insert(schema.auditLog).values({ userId, action, target: recordingId });
}

/** ensureShare + an audit entry the first time the share is created. */
async function ensure(userId: string, recordingId: string) {
  const existed = await getDb().query.recordingShares.findFirst({
    where: eq(schema.recordingShares.recordingId, recordingId),
    columns: { id: true },
  });
  const share = await ensureShare(userId, recordingId);
  if (share && !existed) await audit(userId, "share.created", recordingId);
  return share;
}

async function state(userId: string, recordingId: string) {
  return ownerShareState(userId, recordingId, await origin());
}

export type ShareResult = { ok: true; state: OwnerShareState } | { ok: false; error: string };

const done = async (userId: string, recordingId: string): Promise<ShareResult> => {
  const s = await state(userId, recordingId);
  return s ? { ok: true, state: s } : { ok: false, error: "notFound" };
};

/** Read-only: what the dialog shows (nothing is created until the owner changes something). */
export async function getShareState(recordingId: string): Promise<ShareResult> {
  const userId = await owner(recordingId);
  if (!userId) return { ok: false, error: "notFound" };
  return done(userId, recordingId);
}

/** "Copy link": makes sure the share exists (restricted by default) and returns its URL. */
export async function createShareLink(recordingId: string): Promise<ShareResult> {
  const userId = await owner(recordingId);
  if (!userId) return { ok: false, error: "notFound" };
  if (!(await ensure(userId, recordingId))) return { ok: false, error: "notFound" };
  return done(userId, recordingId);
}

export async function addSharePerson(recordingId: string, email: string): Promise<ShareResult> {
  const userId = await owner(recordingId);
  if (!userId) return { ok: false, error: "notFound" };
  const parsed = shareEmail.safeParse(email);
  if (!parsed.success) return { ok: false, error: "invalidEmail" };
  const share = await ensure(userId, recordingId);
  if (!share) return { ok: false, error: "notFound" };
  const db = getDb();
  const count = await db.$count(
    schema.recordingSharePeople,
    eq(schema.recordingSharePeople.shareId, share.id),
  );
  if (count >= MAX_PEOPLE) return { ok: false, error: "tooMany" };
  await db
    .insert(schema.recordingSharePeople)
    .values({ shareId: share.id, email: parsed.data })
    .onConflictDoNothing();
  await audit(userId, "share.person_added", recordingId);
  return done(userId, recordingId);
}

export async function removeSharePerson(recordingId: string, email: string): Promise<ShareResult> {
  const userId = await owner(recordingId);
  if (!userId) return { ok: false, error: "notFound" };
  const share = await ensure(userId, recordingId);
  if (!share) return { ok: false, error: "notFound" };
  await getDb()
    .delete(schema.recordingSharePeople)
    .where(
      and(
        eq(schema.recordingSharePeople.shareId, share.id),
        eq(schema.recordingSharePeople.email, email.trim().toLowerCase()),
      ),
    );
  await audit(userId, "share.person_removed", recordingId);
  return done(userId, recordingId);
}

export async function setShareAccess(
  recordingId: string,
  access: "restricted" | "anyone",
): Promise<ShareResult> {
  const userId = await owner(recordingId);
  if (!userId || !["restricted", "anyone"].includes(access))
    return { ok: false, error: "notFound" };
  const share = await ensure(userId, recordingId);
  if (!share) return { ok: false, error: "notFound" };
  await getDb()
    .update(schema.recordingShares)
    .set({ access })
    .where(eq(schema.recordingShares.id, share.id));
  await audit(userId, `share.access_${access}`, recordingId);
  return done(userId, recordingId);
}

export async function setShareParts(
  recordingId: string,
  parts: Record<string, boolean>,
): Promise<ShareResult> {
  const userId = await owner(recordingId);
  if (!userId) return { ok: false, error: "notFound" };
  const clean = normalizeParts(parts);
  if (!SHARE_PARTS.some((p) => p !== "audio" && clean[p])) return { ok: false, error: "nothing" };
  const share = await ensure(userId, recordingId);
  if (!share) return { ok: false, error: "notFound" };
  await getDb()
    .update(schema.recordingShares)
    .set({ parts: clean })
    .where(eq(schema.recordingShares.id, share.id));
  await audit(userId, "share.parts_changed", recordingId);
  return done(userId, recordingId);
}

/** New link: whoever has the old one loses access (people added keep theirs via the new link). */
export async function resetShareLink(recordingId: string): Promise<ShareResult> {
  const userId = await owner(recordingId);
  if (!userId) return { ok: false, error: "notFound" };
  const share = await ensure(userId, recordingId);
  if (!share) return { ok: false, error: "notFound" };
  await getDb()
    .update(schema.recordingShares)
    .set(rotatedLink())
    .where(eq(schema.recordingShares.id, share.id));
  await audit(userId, "share.link_reset", recordingId);
  return done(userId, recordingId);
}

/** Stop sharing: removes the link, the people and the views log. */
export async function stopSharing(recordingId: string): Promise<ShareResult> {
  const userId = await owner(recordingId);
  if (!userId) return { ok: false, error: "notFound" };
  await getDb()
    .delete(schema.recordingShares)
    .where(
      and(
        eq(schema.recordingShares.recordingId, recordingId),
        eq(schema.recordingShares.userId, userId),
      ),
    );
  await audit(userId, "share.deleted", recordingId);
  return done(userId, recordingId);
}

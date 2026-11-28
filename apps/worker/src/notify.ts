import { decryptSecret, encryptSecret } from "@opennotetaker/core";
import type { Db } from "@opennotetaker/db";
import { schema } from "@opennotetaker/db";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { generateVAPIDKeys, sendNotification } from "web-push";
import type { PipelineContext } from "./pipeline/context";

const VAPID_KEY = "vapid";
/** VAPID contact. A project URL, so no personal email leaves the server. */
const VAPID_SUBJECT = "https://github.com/rxberto/OpenNotetaker";

/**
 * Generates the instance's VAPID key pair on first boot (no config needed). The private
 * key is stored encrypted with APP_ENCRYPTION_KEY; the web app only reads the public one.
 */
export async function ensureVapidKeys(db: Db, encryptionKey: string) {
  const existing = await db.query.appSecrets.findFirst({
    where: eq(schema.appSecrets.key, VAPID_KEY),
  });
  if (existing?.publicValue) {
    return {
      publicKey: existing.publicValue,
      privateKey: decryptSecret(existing.value, encryptionKey),
    };
  }
  const keys = generateVAPIDKeys();
  await db
    .insert(schema.appSecrets)
    .values({
      key: VAPID_KEY,
      value: encryptSecret(keys.privateKey, encryptionKey),
      publicValue: keys.publicKey,
    })
    .onConflictDoNothing();
  return ensureVapidKeys(db, encryptionKey); // re-read: another boot may have won the race
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export function buildPayload(
  rec: { id: string; title: string | null },
  outcome: "done" | "failed",
): PushPayload {
  return outcome === "done"
    ? {
        title: "Grabación lista",
        body: rec.title ?? "Tu grabación ya está transcrita y analizada.",
        url: `/recordings/${rec.id}`,
        tag: rec.id,
      }
    : {
        title: "No se pudo procesar",
        body: rec.title ?? "Una grabación ha fallado. Puedes reintentarla.",
        url: `/recordings/${rec.id}`,
        tag: rec.id,
      };
}

/**
 * Sends one notification per subscription when a recording finishes or fails.
 * Idempotent through recordings.notified_at. Payloads are end-to-end encrypted (RFC 8291):
 * push services (Apple, Google, Mozilla) can't read them.
 */
export async function notifyRecording(
  ctx: PipelineContext,
  recordingId: string,
  outcome: "done" | "failed",
) {
  const { db, log } = ctx;
  const rec = await db.query.recordings.findFirst({
    where: and(eq(schema.recordings.id, recordingId), isNull(schema.recordings.notifiedAt)),
    columns: { id: true, userId: true, title: true, source: true },
  });
  if (!rec) return;
  const settings = await db.query.userSettings.findFirst({
    where: eq(schema.userSettings.userId, rec.userId),
  });
  const subs = await db.query.pushSubscriptions.findMany({
    where: eq(schema.pushSubscriptions.userId, rec.userId),
  });
  await db
    .update(schema.recordings)
    .set({ notifiedAt: new Date() })
    .where(eq(schema.recordings.id, rec.id));
  if (settings?.notifyOnDone === false || subs.length === 0) return;

  const vapid = await ensureVapidKeys(db, ctx.env.APP_ENCRYPTION_KEY);
  const payload: PushPayload =
    outcome === "done"
      ? {
          title: rec.source === "plaud" ? "Grabación de Plaud lista" : "Grabación lista",
          body: rec.title ?? "Tu grabación ya está transcrita y analizada.",
          url: `/recordings/${rec.id}`,
          tag: rec.id,
        }
      : {
          title: "No se pudo procesar",
          body: rec.title ?? "Una grabación ha fallado. Puedes reintentarla.",
          url: `/recordings/${rec.id}`,
          tag: rec.id,
        };

  let sent = 0;
  for (const sub of subs) {
    try {
      await sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), {
        vapidDetails: {
          subject: VAPID_SUBJECT,
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
        },
        TTL: 24 * 3600,
      });
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      // Gone/expired subscriptions are removed; anything else is just logged (no content).
      if (status === 404 || status === 410) {
        await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, sub.id));
      } else {
        log.warn({ recordingId, status }, "push failed");
      }
    }
  }
  log.info({ recordingId, outcome, sent }, "push sent");
}

/** Security alert to specific users' devices, regardless of their notification setting. */
export async function notifyUsers(
  ctx: PipelineContext,
  userIds: string[],
  title: string,
  body: string,
) {
  const { db } = ctx;
  if (userIds.length === 0) return;
  const subs = await db.query.pushSubscriptions.findMany({
    where: inArray(schema.pushSubscriptions.userId, userIds),
  });
  if (subs.length === 0) return;
  const vapid = await ensureVapidKeys(db, ctx.env.APP_ENCRYPTION_KEY);
  const payload = JSON.stringify({ title, body, url: "/settings/providers", tag: "security" });
  for (const sub of subs) {
    try {
      await sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, {
        vapidDetails: {
          subject: VAPID_SUBJECT,
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
        },
        TTL: 24 * 3600,
        urgency: "high",
      });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, sub.id));
      }
    }
  }
}

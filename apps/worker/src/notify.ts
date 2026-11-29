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

type Lang = "es" | "en";
const lang = (l: string | null | undefined): Lang => (l === "en" ? "en" : "es");

const RECORDING_TEXT = {
  es: {
    done: "Grabación lista",
    donePlaud: "Grabación de Plaud lista",
    doneBody: "Tu grabación ya está transcrita y analizada.",
    failed: "No se pudo procesar",
    failedBody: "Una grabación ha fallado. Puedes reintentarla.",
  },
  en: {
    done: "Recording ready",
    donePlaud: "Plaud recording ready",
    doneBody: "Your recording is transcribed and analyzed.",
    failed: "Couldn't process it",
    failedBody: "A recording failed. You can retry it.",
  },
} as const;

/** System notices (reconnect, backup failure) in each user's UI language. */
export const SYSTEM_MESSAGES = {
  plaudReauth: {
    url: "/settings#sources",
    es: {
      title: "Reconecta tu Plaud",
      body: "La sesión con Plaud ha caducado. Entra en Ajustes y pulsa «Reconectar» para seguir importando.",
    },
    en: {
      title: "Reconnect your Plaud",
      body: "Your Plaud session expired. Open Settings and tap “Reconnect” to keep importing.",
    },
  },
  driveReauth: {
    url: "/settings#drive",
    es: {
      title: "Reconecta Google",
      body: "El permiso de Google ha caducado. Entra en Ajustes y pulsa «Reconectar» para seguir archivando.",
    },
    en: {
      title: "Reconnect Google",
      body: "Google access expired. Open Settings and tap “Reconnect” to keep archiving.",
    },
  },
  backupFailed: {
    url: "/settings#backups",
    es: {
      title: "La copia de seguridad ha fallado",
      body: "La copia nocturna de la base de datos no se pudo hacer. Revisa los logs del worker.",
    },
    en: {
      title: "Backup failed",
      body: "Tonight's database backup couldn't be made. Check the worker logs.",
    },
  },
} as const;
export type SystemMessage = keyof typeof SYSTEM_MESSAGES;

export function buildPayload(
  rec: { id: string; title: string | null; source?: string },
  outcome: "done" | "failed",
  locale?: string | null,
): PushPayload {
  const T = RECORDING_TEXT[lang(locale)];
  return outcome === "done"
    ? {
        title: rec.source === "plaud" ? T.donePlaud : T.done,
        body: rec.title ?? T.doneBody,
        url: `/recordings/${rec.id}`,
        tag: rec.id,
      }
    : {
        title: T.failed,
        body: rec.title ?? T.failedBody,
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
  const payload = buildPayload(rec, outcome, settings?.locale);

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

/**
 * Notice to specific users' devices, regardless of their notification setting: a system message
 * (localized per user) or raw text (security alerts composed by the web).
 */
export async function notifyUsers(
  ctx: PipelineContext,
  userIds: string[],
  message: SystemMessage | { title: string; body: string; url?: string },
) {
  const { db } = ctx;
  if (userIds.length === 0) return;
  const subs = await db.query.pushSubscriptions.findMany({
    where: inArray(schema.pushSubscriptions.userId, userIds),
  });
  if (subs.length === 0) return;
  const locales = new Map(
    (
      await db
        .select({ userId: schema.userSettings.userId, locale: schema.userSettings.locale })
        .from(schema.userSettings)
        .where(inArray(schema.userSettings.userId, userIds))
    ).map((r) => [r.userId, r.locale]),
  );
  const payloadFor = (userId: string) => {
    if (typeof message !== "string") {
      return JSON.stringify({
        title: message.title,
        body: message.body,
        url: message.url ?? "/settings/providers",
        tag: "security",
      });
    }
    const m = SYSTEM_MESSAGES[message];
    return JSON.stringify({ ...m[lang(locales.get(userId))], url: m.url, tag: message });
  };
  const vapid = await ensureVapidKeys(db, ctx.env.APP_ENCRYPTION_KEY);
  for (const sub of subs) {
    try {
      await sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payloadFor(sub.userId), {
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

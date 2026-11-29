import "server-only";
import { loadWebEnv } from "@opennotetaker/config";
import { decryptSecret, encryptSecret } from "@opennotetaker/core";
import { openIntegrationTokens, saveIntegration, schema } from "@opennotetaker/db";
import {
  createPkce,
  exchangeGoogleCode,
  GOOGLE_SERVICE_SCOPES,
  type GoogleService,
  googleAuthorizeUrl,
  revokeGoogleToken,
} from "@opennotetaker/providers";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { sendArchive } from "./queue";

/**
 * Google connections from Settings, independent from the sign-in (openid/email/profile only).
 * One `integrations` row (provider google) holds every granted service, added incrementally:
 * - drive: `drive.file`, non-sensitive, only files OpenNotetaker creates;
 * - calendar: `calendar.app.created`, only the "OpenNotetaker" calendar it creates.
 * Offline access (refresh token), PKCE, state in an encrypted cookie bound to the user.
 */
const COOKIE = "ont_google_oauth";
const COOKIE_PATH = "/api/integrations/google";
const TTL_MS = 10 * 60_000;

const masterKey = () => process.env.APP_ENCRYPTION_KEY as string;
const fixtures = () => process.env.AI_PROVIDERS === "fixtures";
export const googleClient = () => {
  const env = loadWebEnv(); // resolves GOOGLE_CLIENT_SECRET_FILE too
  return { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
};
export const SERVICE_ANCHOR: Record<GoogleService, string> = { drive: "drive", calendar: "gcal" };

export async function googleRedirectUri(): Promise<string> {
  const h = await headers();
  const origin =
    process.env.AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  return `${origin.replace(/\/$/, "")}${COOKIE_PATH}/callback`;
}

const Pending = z.object({
  state: z.string(),
  verifier: z.string(),
  redirectUri: z.string(),
  userId: z.string(),
  service: z.enum(["drive", "calendar"]),
  scopes: z.array(z.string()),
  exp: z.number(),
});

export class GoogleConnectError extends Error {}

async function googleRow(userId: string) {
  return getDb().query.integrations.findFirst({
    where: and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, "google")),
  });
}

/** Services this user has connected (scopes we hold and haven't been told to stop using). */
export async function googleServices(userId: string) {
  const row = await googleRow(userId);
  const scopes = row?.scopes ?? [];
  return {
    status: (row?.status ?? null) as "active" | "reauth" | "error" | null,
    drive: !!row && scopes.includes(GOOGLE_SERVICE_SCOPES.drive),
    calendar: !!row && scopes.includes(GOOGLE_SERVICE_SCOPES.calendar),
    lastSyncAt: row?.lastSyncAt ?? null,
  };
}

/** Starts the consent for one service, asking again for the ones already connected. */
export async function beginGoogleConnect(
  userId: string,
  service: GoogleService,
  email?: string | null,
): Promise<string> {
  const row = await googleRow(userId);
  const keep = (row?.scopes ?? []).filter((s) =>
    (Object.values(GOOGLE_SERVICE_SCOPES) as string[]).includes(s),
  );
  const scopes = [...new Set([...keep, GOOGLE_SERVICE_SCOPES[service]])];
  if (fixtures()) {
    // Offline demo: the worker/web talk to a simulated Google (no account involved).
    await saveIntegration(
      getDb(),
      masterKey(),
      userId,
      "google",
      {
        accessToken: "fixture",
        refreshToken: "fixture",
        expiresAt: Date.now() + 86_400_000,
        clientId: "google",
      },
      { status: "active", scopes },
    );
    await audit(userId, `integration.google.${service}.connected`);
    return `/settings?google=connected&service=${service}#${SERVICE_ANCHOR[service]}`;
  }
  const redirectUri = await googleRedirectUri();
  const { verifier, challenge, state } = createPkce();
  const pending = {
    state,
    verifier,
    redirectUri,
    userId,
    service,
    scopes,
    exp: Date.now() + TTL_MS,
  };
  (await cookies()).set(COOKIE, encryptSecret(JSON.stringify(pending), masterKey()), {
    httpOnly: true,
    secure: redirectUri.startsWith("https://"),
    sameSite: "lax",
    path: COOKIE_PATH,
    maxAge: TTL_MS / 1000,
  });
  return googleAuthorizeUrl(googleClient(), {
    redirectUri,
    challenge,
    state,
    scopes,
    loginHint: email ?? undefined,
  });
}

/** Returns the service that was connected (for the redirect back to its card). */
export async function completeGoogleConnect(
  userId: string,
  params: URLSearchParams,
): Promise<GoogleService> {
  const jar = await cookies();
  const raw = jar.get(COOKIE)?.value;
  jar.delete({ name: COOKIE, path: COOKIE_PATH });
  if (!raw) throw new GoogleConnectError("missing_state");
  let pending: z.infer<typeof Pending>;
  try {
    pending = Pending.parse(JSON.parse(decryptSecret(raw, masterKey())));
  } catch {
    throw new GoogleConnectError("bad_state");
  }
  if (pending.exp < Date.now()) throw new GoogleConnectError("expired");
  if (pending.userId !== userId) throw new GoogleConnectError("wrong_user");
  if (params.get("state") !== pending.state) throw new GoogleConnectError("bad_state");
  if (params.get("error")) throw new GoogleConnectError("denied");
  const code = params.get("code");
  if (!code) throw new GoogleConnectError("no_code");

  const tokens = await exchangeGoogleCode(googleClient(), {
    code,
    verifier: pending.verifier,
    redirectUri: pending.redirectUri,
    required: [GOOGLE_SERVICE_SCOPES[pending.service]],
  });
  const existing = await googleRow(userId);
  await saveIntegration(
    getDb(),
    masterKey(),
    userId,
    "google",
    {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      clientId: "google",
    },
    {
      status: "active",
      // Only the services we manage and Google actually granted.
      scopes: tokens.scopes.filter((s) => pending.scopes.includes(s)),
    },
  );
  await audit(
    userId,
    `integration.google.${pending.service}.${existing ? "reconnected" : "connected"}`,
  );
  return pending.service;
}

/**
 * Stops using one service. If another one is still connected the grant stays (we drop the scope
 * from our record and never use it again); when none is left, the tokens are deleted and the grant
 * is revoked at Google. Nothing already in Drive or Calendar is touched.
 */
export async function disconnectGoogle(userId: string, service: GoogleService) {
  const db = getDb();
  const row = await googleRow(userId);
  if (!row) return;
  const remaining = row.scopes.filter((s) => s !== GOOGLE_SERVICE_SCOPES[service]);
  const managed = (Object.values(GOOGLE_SERVICE_SCOPES) as string[]).filter((s) =>
    remaining.includes(s),
  );
  if (managed.length > 0) {
    await db
      .update(schema.integrations)
      .set({ scopes: remaining, updatedAt: new Date() })
      .where(eq(schema.integrations.id, row.id));
  } else {
    await db.delete(schema.integrations).where(eq(schema.integrations.id, row.id));
    if (!fixtures()) {
      try {
        await revokeGoogleToken(openIntegrationTokens(row, masterKey()).refreshToken);
      } catch {}
    }
  }
  if (service === "drive") await setArchiveToDrive(userId, false);
  await audit(userId, `integration.google.${service}.disconnected`);
}

export async function getDriveStatus(userId: string) {
  const db = getDb();
  const g = await googleServices(userId);
  if (!g.drive || !g.status) return null;
  const row = { status: g.status, lastSyncAt: g.lastSyncAt };
  const [settings, [counts]] = await Promise.all([
    db.query.userSettings.findFirst({
      where: eq(schema.userSettings.userId, userId),
      columns: { archiveToDrive: true },
    }),
    db
      .select({
        archived: sql<number>`count(*) filter (where ${schema.recordings.archivedAt} is not null)::int`,
        pending: sql<number>`count(*) filter (where ${schema.recordings.archivedAt} is null)::int`,
      })
      .from(schema.recordings)
      .where(and(eq(schema.recordings.userId, userId), eq(schema.recordings.status, "done"))),
  ]);
  return {
    ...row,
    archiveToDrive: settings?.archiveToDrive ?? false,
    archived: counts?.archived ?? 0,
    pending: counts?.pending ?? 0,
  };
}

/** Turns the automatic archive on/off. Turning it on never uploads the backlog by itself. */
export async function setArchiveToDrive(userId: string, on: boolean) {
  const current = await getDb().query.userSettings.findFirst({
    where: eq(schema.userSettings.userId, userId),
    columns: { archiveToDrive: true },
  });
  if ((current?.archiveToDrive ?? false) === on) return; // no change, no audit row
  await getDb()
    .insert(schema.userSettings)
    .values({ userId, archiveToDrive: on })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { archiveToDrive: on } });
  await audit(userId, on ? "drive.archive.enabled" : "drive.archive.disabled");
}

/** "Archive the earlier ones too": queues finished recordings not yet in Drive (oldest first). */
export async function archiveBacklog(userId: string): Promise<number> {
  const rows = await getDb()
    .select({ id: schema.recordings.id })
    .from(schema.recordings)
    .where(
      and(
        eq(schema.recordings.userId, userId),
        eq(schema.recordings.status, "done"),
        isNull(schema.recordings.archivedAt),
      ),
    )
    .orderBy(asc(schema.recordings.createdAt))
    .limit(500);
  await sendArchive(rows.map((r) => r.id));
  return rows.length;
}

async function audit(userId: string, action: string) {
  await getDb().insert(schema.auditLog).values({ userId, action, target: "google" });
}

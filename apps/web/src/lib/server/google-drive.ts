import "server-only";
import { loadWebEnv } from "@opennotetaker/config";
import { decryptSecret, encryptSecret } from "@opennotetaker/core";
import { openIntegrationTokens, saveIntegration, schema } from "@opennotetaker/db";
import {
  createPkce,
  DRIVE_FILE_SCOPE,
  exchangeGoogleCode,
  googleAuthorizeUrl,
  revokeGoogleToken,
} from "@opennotetaker/providers";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { sendArchive } from "./queue";

/**
 * "Connect Google Drive" (Settings), independent from the Google sign-in: its own consent with
 * the non-sensitive `drive.file` scope (only files OpenNotetaker creates) and offline access.
 * The refresh token is sealed in `integrations` (provider google), bound to the user.
 */
const COOKIE = "ont_google_oauth";
const COOKIE_PATH = "/api/integrations/google";
const TTL_MS = 10 * 60_000;

const masterKey = () => process.env.APP_ENCRYPTION_KEY as string;
const fixtures = () => process.env.AI_PROVIDERS === "fixtures";
const googleClient = () => {
  const env = loadWebEnv(); // resolves GOOGLE_CLIENT_SECRET_FILE too
  return { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
};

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
  exp: z.number(),
});

export class GoogleConnectError extends Error {}

export async function beginGoogleConnect(userId: string, email?: string | null): Promise<string> {
  if (fixtures()) {
    // Offline demo: the worker talks to a simulated Drive (no Google account involved).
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
      { status: "active", scopes: [DRIVE_FILE_SCOPE] },
    );
    await audit(userId, "integration.google.connected");
    return "/settings?drive=connected#drive";
  }
  const redirectUri = await googleRedirectUri();
  const { verifier, challenge, state } = createPkce();
  const pending = { state, verifier, redirectUri, userId, exp: Date.now() + TTL_MS };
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
    loginHint: email ?? undefined,
  });
}

export async function completeGoogleConnect(userId: string, params: URLSearchParams) {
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
  });
  const existing = await getDriveStatus(userId);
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
    { status: "active", scopes: tokens.scopes },
  );
  await audit(userId, existing ? "integration.google.reconnected" : "integration.google.connected");
}

/** Removes the sealed tokens and revokes the grant at Google. Files already in Drive stay. */
export async function disconnectGoogle(userId: string) {
  const db = getDb();
  const where = and(
    eq(schema.integrations.userId, userId),
    eq(schema.integrations.provider, "google"),
  );
  const row = await db.query.integrations.findFirst({ where });
  if (!row) return;
  await db.delete(schema.integrations).where(where);
  if (!fixtures()) {
    try {
      await revokeGoogleToken(openIntegrationTokens(row, masterKey()).refreshToken);
    } catch {}
  }
  await audit(userId, "integration.google.disconnected");
}

export async function getDriveStatus(userId: string) {
  const db = getDb();
  const row = await db.query.integrations.findFirst({
    where: and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, "google")),
    columns: { status: true, lastSyncAt: true },
  });
  if (!row) return null;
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
  await getDb().insert(schema.auditLog).values({ userId, action, target: "google_drive" });
}

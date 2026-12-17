import "server-only";
import { decryptSecret, encryptSecret } from "@opennotetaker/core";
import { getOAuthClient, saveIntegration, saveOAuthClient, schema } from "@opennotetaker/db";
import {
  createPkce,
  discoverPlaud,
  exchangePlaudCode,
  plaudAuthorizeUrl,
  registerPlaudClient,
} from "@opennotetaker/providers";
import { and, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { sendPoll } from "./queue";

const COOKIE = "ont_plaud_oauth";
const COOKIE_PATH = "/api/integrations/plaud";
const TTL_MS = 10 * 60_000;

export const IMPORT_SINCE = ["new", "7", "30"] as const;
export type ImportSince = (typeof IMPORT_SINCE)[number];

const masterKey = () => process.env.APP_ENCRYPTION_KEY as string;
const fixtures = () => process.env.AI_PROVIDERS === "fixtures";

/** Public callback URL. AUTH_URL wins (behind proxies the Host header can't be trusted). */
export async function plaudRedirectUri(): Promise<string> {
  const h = await headers();
  const origin =
    process.env.AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  return `${origin.replace(/\/$/, "")}${COOKIE_PATH}/callback`;
}

/** Where the first sync starts: only new recordings by default, so connecting never surprises with costs. */
export function initialCursor(since: ImportSince, now = new Date()): string {
  const days = since === "new" ? 0 : Number(since);
  return new Date(now.getTime() - days * 24 * 3600 * 1000).toISOString();
}

const Pending = z.object({
  state: z.string(),
  verifier: z.string(),
  clientId: z.string(),
  redirectUri: z.string(),
  userId: z.string(),
  since: z.enum(IMPORT_SINCE),
  exp: z.number(),
});

/**
 * Starts "Connect Plaud": registers this instance with Plaud once (dynamic client
 * registration), then sends the user to Plaud's sign-in with PKCE. The verifier and state travel
 * in a short-lived, encrypted, httpOnly cookie bound to this user.
 */
export async function beginPlaudConnect(userId: string, since: ImportSince): Promise<string> {
  if (fixtures()) {
    await saveIntegration(
      getDb(),
      masterKey(),
      userId,
      "plaud",
      {
        accessToken: "fixture",
        refreshToken: "fixture",
        expiresAt: Date.now() + 86_400_000,
        clientId: "fixture",
      },
      { cursor: initialCursor(since), status: "active" },
    );
    await audit(userId, "integration.plaud.connected");
    await sendPoll(userId);
    return "/settings?plaud=connected";
  }
  const db = getDb();
  const redirectUri = await plaudRedirectUri();
  const meta = await discoverPlaud();
  let clientId = await getOAuthClient(db, masterKey(), "plaud", redirectUri);
  if (!clientId) {
    clientId = await registerPlaudClient(meta, redirectUri);
    await saveOAuthClient(db, masterKey(), "plaud", redirectUri, clientId);
  }
  const { verifier, challenge, state } = createPkce();
  const pending = {
    state,
    verifier,
    clientId,
    redirectUri,
    userId,
    since,
    exp: Date.now() + TTL_MS,
  };
  (await cookies()).set(COOKIE, encryptSecret(JSON.stringify(pending), masterKey()), {
    httpOnly: true,
    secure: redirectUri.startsWith("https://"),
    sameSite: "lax", // sent on Plaud's top-level redirect back, not on cross-site subrequests
    path: COOKIE_PATH,
    maxAge: TTL_MS / 1000,
  });
  return plaudAuthorizeUrl(meta, { clientId, redirectUri, challenge, state });
}

export class PlaudConnectError extends Error {}

/** Finishes the OAuth flow: checks state + user, exchanges the code and stores the tokens sealed. */
export async function completePlaudConnect(userId: string, params: URLSearchParams) {
  const jar = await cookies();
  const raw = jar.get(COOKIE)?.value;
  jar.delete({ name: COOKIE, path: COOKIE_PATH });
  if (!raw) throw new PlaudConnectError("missing_state");
  let pending: z.infer<typeof Pending>;
  try {
    pending = Pending.parse(JSON.parse(decryptSecret(raw, masterKey())));
  } catch {
    throw new PlaudConnectError("bad_state");
  }
  if (pending.exp < Date.now()) throw new PlaudConnectError("expired");
  if (pending.userId !== userId) throw new PlaudConnectError("wrong_user");
  if (params.get("state") !== pending.state) throw new PlaudConnectError("bad_state");
  if (params.get("error")) throw new PlaudConnectError("denied");
  const code = params.get("code");
  if (!code) throw new PlaudConnectError("no_code");

  const tokens = await exchangePlaudCode(await discoverPlaud(), {
    clientId: pending.clientId,
    code,
    verifier: pending.verifier,
    redirectUri: pending.redirectUri,
  });
  const db = getDb();
  const existing = await db.query.integrations.findFirst({
    where: and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, "plaud")),
    columns: { cursor: true },
  });
  await saveIntegration(
    db,
    masterKey(),
    userId,
    "plaud",
    { ...tokens, clientId: pending.clientId },
    {
      // Reconnecting keeps where the last sync left off; a first connection uses the user's choice.
      cursor: existing?.cursor ?? initialCursor(pending.since),
      status: "active",
    },
  );
  await audit(userId, existing ? "integration.plaud.reconnected" : "integration.plaud.connected");
  await sendPoll(userId);
}

export async function disconnectPlaud(userId: string) {
  const db = getDb();
  await db
    .delete(schema.integrations)
    .where(and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, "plaud")));
  await audit(userId, "integration.plaud.disconnected");
}

export async function getPlaudStatus(userId: string) {
  const row = await getDb().query.integrations.findFirst({
    where: and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, "plaud")),
    columns: { status: true, lastSyncAt: true, createdAt: true },
  });
  if (!row) return null;
  const [imported] = await getDb()
    .select({ id: schema.recordings.id })
    .from(schema.recordings)
    .where(and(eq(schema.recordings.userId, userId), eq(schema.recordings.source, "plaud")));
  return { ...row, hasImports: !!imported };
}

/** Whether new Plaud recordings are processed on arrival (default) or wait for "Generate". */
export async function getPlaudAutoProcess(userId: string): Promise<boolean> {
  const row = await getDb().query.userSettings.findFirst({
    where: eq(schema.userSettings.userId, userId),
    columns: { autoProcessPlaud: true },
  });
  return row?.autoProcessPlaud ?? true;
}

export async function setPlaudAutoProcess(userId: string, on: boolean) {
  if ((await getPlaudAutoProcess(userId)) === on) return; // no change, no audit row
  await getDb()
    .insert(schema.userSettings)
    .values({ userId, autoProcessPlaud: on })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { autoProcessPlaud: on } });
  await audit(userId, on ? "plaud.autoprocess.enabled" : "plaud.autoprocess.disabled");
}

async function audit(userId: string, action: string) {
  await getDb().insert(schema.auditLog).values({ userId, action, target: "plaud" });
}

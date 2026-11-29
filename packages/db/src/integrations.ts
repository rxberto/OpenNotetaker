import { openSecret, sealSecret } from "@opennotetaker/core";
import { and, eq } from "drizzle-orm";
import type { Db } from "./client";
import * as schema from "./schema";

export type IntegrationName = (typeof schema.integrationProvider.enumValues)[number];

/** Integration statuses: active, reauth (user must sign in again), error (temporary). */
export type IntegrationStatus = "active" | "reauth" | "error";

/** Tokens are bound to provider + user: a row copied to another user won't decrypt. */
export const integrationContext = (provider: IntegrationName, userId: string) =>
  `integration:${provider}:${userId}`;

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  /** OAuth client the tokens belong to (dynamic registration). */
  clientId: string;
}

export async function saveIntegration(
  db: Db,
  masterKey: string,
  userId: string,
  provider: IntegrationName,
  tokens: StoredTokens,
  opts: { cursor?: string | null; status?: IntegrationStatus; scopes?: string[] } = {},
) {
  const encryptedTokens = sealSecret(
    JSON.stringify(tokens),
    masterKey,
    integrationContext(provider, userId),
  );
  await db
    .insert(schema.integrations)
    .values({
      userId,
      provider,
      encryptedTokens,
      status: opts.status ?? "active",
      cursor: opts.cursor ?? null,
      scopes: opts.scopes ?? [],
    })
    .onConflictDoUpdate({
      target: [schema.integrations.userId, schema.integrations.provider],
      set: {
        encryptedTokens,
        status: opts.status ?? "active",
        ...(opts.cursor !== undefined ? { cursor: opts.cursor } : {}),
        ...(opts.scopes ? { scopes: opts.scopes } : {}),
        updatedAt: new Date(),
      },
    });
}

/** Rotated tokens after a refresh (status/cursor untouched). */
export async function updateIntegrationTokens(
  db: Db,
  masterKey: string,
  userId: string,
  provider: IntegrationName,
  tokens: StoredTokens,
) {
  await db
    .update(schema.integrations)
    .set({
      encryptedTokens: sealSecret(
        JSON.stringify(tokens),
        masterKey,
        integrationContext(provider, userId),
      ),
      updatedAt: new Date(),
    })
    .where(and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, provider)));
}

export function openIntegrationTokens(
  row: { userId: string; provider: IntegrationName; encryptedTokens: string },
  masterKey: string,
): StoredTokens {
  return JSON.parse(
    openSecret(row.encryptedTokens, masterKey, integrationContext(row.provider, row.userId)),
  ) as StoredTokens;
}

/** Instance-level OAuth client registered with a provider for one redirect URI. */
const clientKey = (provider: IntegrationName) => `oauth_client:${provider}`;

export async function getOAuthClient(
  db: Db,
  masterKey: string,
  provider: IntegrationName,
  redirectUri: string,
): Promise<string | null> {
  const row = await db.query.appSecrets.findFirst({
    where: eq(schema.appSecrets.key, clientKey(provider)),
  });
  // The client is bound to its redirect URI: a new public URL needs a new registration.
  if (!row || row.publicValue !== redirectUri) return null;
  return openSecret(row.value, masterKey, clientKey(provider));
}

export async function saveOAuthClient(
  db: Db,
  masterKey: string,
  provider: IntegrationName,
  redirectUri: string,
  clientId: string,
) {
  const value = sealSecret(clientId, masterKey, clientKey(provider));
  await db
    .insert(schema.appSecrets)
    .values({ key: clientKey(provider), value, publicValue: redirectUri })
    .onConflictDoUpdate({
      target: schema.appSecrets.key,
      set: { value, publicValue: redirectUri },
    });
}

/** Re-seals every integration token and OAuth client under a new master key (inside a tx). */
export async function resealIntegrations(
  tx: Pick<Db, "query" | "update">,
  oldKey: string,
  newKey: string,
) {
  const rows = await tx.query.integrations.findMany();
  for (const row of rows) {
    const ctx = integrationContext(row.provider, row.userId);
    await tx
      .update(schema.integrations)
      .set({
        encryptedTokens: sealSecret(openSecret(row.encryptedTokens, oldKey, ctx), newKey, ctx),
      })
      .where(eq(schema.integrations.id, row.id));
  }
  return rows.length;
}

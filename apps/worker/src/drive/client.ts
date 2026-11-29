import path from "node:path";
import {
  openIntegrationTokens,
  type StoredTokens,
  schema,
  updateIntegrationTokens,
} from "@opennotetaker/db";
import {
  DRIVE_FILE_SCOPE,
  DriveClient,
  FakeDrive,
  GoogleAuthError,
  refreshGoogleTokens,
} from "@opennotetaker/providers";
import { and, eq } from "drizzle-orm";
import { notifyUsers } from "../notify";
import type { PipelineContext } from "../pipeline/context";

type IntegrationRow = typeof schema.integrations.$inferSelect;

/** Thrown when the user has no usable Drive connection (not connected, or must reconnect). */
export class DriveUnavailableError extends Error {
  constructor(readonly reason: "not_connected" | "reauth" | "not_configured") {
    super(`Google Drive unavailable (${reason})`);
    this.name = "DriveUnavailableError";
  }
}

/**
 * Fixtures mode: a simulated Drive persisted under STORAGE_DIR (the e2e inspects it). Loaded from
 * disk on every use so it always reflects the directory (jobs run one at a time per queue).
 */
export const fixtureDrive = (ctx: PipelineContext) =>
  new FakeDrive("fixture", path.join(ctx.env.STORAGE_DIR, "fixture-drive"));

const refreshMargin = 5 * 60_000;

async function markReauth(ctx: PipelineContext, row: IntegrationRow) {
  if (row.status === "reauth") return;
  await ctx.db
    .update(schema.integrations)
    .set({ status: "reauth", updatedAt: new Date() })
    .where(eq(schema.integrations.id, row.id));
  row.status = "reauth";
  await notifyUsers(
    ctx,
    [row.userId],
    "Reconecta Google Drive",
    "El permiso de Drive ha caducado. Entra en Ajustes y pulsa «Reconectar» para seguir archivando.",
  ).catch(() => {});
}

/**
 * Drive client for one user: tokens are opened only in memory, refreshed shortly before expiry
 * (the rotation is stored sealed again) and a rejected grant flips the integration to
 * "reauth" with one push notification.
 */
export async function driveFor(ctx: PipelineContext, userId: string): Promise<DriveClient> {
  const row = await ctx.db.query.integrations.findFirst({
    where: and(eq(schema.integrations.userId, userId), eq(schema.integrations.provider, "google")),
  });
  // Drive may have been disconnected while Calendar stays: then the scope is gone from our record.
  if (!row) throw new DriveUnavailableError("not_connected");
  if (!row.scopes.includes(DRIVE_FILE_SCOPE)) throw new DriveUnavailableError("not_connected");
  if (row.status === "reauth") throw new DriveUnavailableError("reauth");

  if (ctx.env.AI_PROVIDERS === "fixtures") {
    const drive = fixtureDrive(ctx);
    return new DriveClient({ getAccessToken: async () => drive.token, fetch: drive.fetch });
  }
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = ctx.env;
  if (!clientId || !clientSecret) throw new DriveUnavailableError("not_configured");

  let tokens: StoredTokens = openIntegrationTokens(row, ctx.env.APP_ENCRYPTION_KEY);
  return new DriveClient({
    getAccessToken: async () => {
      if (tokens.expiresAt - Date.now() > refreshMargin) return tokens.accessToken;
      try {
        const next = await refreshGoogleTokens({ clientId, clientSecret }, tokens.refreshToken);
        tokens = { ...tokens, ...next, clientId: "google" };
        await updateIntegrationTokens(ctx.db, ctx.env.APP_ENCRYPTION_KEY, userId, "google", {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresAt: tokens.expiresAt,
          clientId: "google",
        });
        return tokens.accessToken;
      } catch (err) {
        if (err instanceof GoogleAuthError && err.reauth) {
          await markReauth(ctx, row);
          throw new DriveUnavailableError("reauth");
        }
        throw err;
      }
    },
  });
}

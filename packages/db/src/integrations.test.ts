import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rotateMasterKey } from "./ai-config";
import { createDb } from "./client";
import {
  getOAuthClient,
  openIntegrationTokens,
  saveIntegration,
  saveOAuthClient,
  updateIntegrationTokens,
} from "./integrations";
import { runMigrations } from "./migrate";
import * as schema from "./schema";

const url = process.env.TEST_DATABASE_URL;
const tokens = {
  accessToken: "plaud-access-SECRET-1",
  refreshToken: "plaud-refresh-SECRET-1",
  expiresAt: 1_900_000_000_000,
  clientId: "cid-1",
};

describe.skipIf(!url)("integration token store (Postgres)", () => {
  const { db, close } = url ? createDb(url, { max: 2 }) : ({} as ReturnType<typeof createDb>);
  const master = randomBytes(32).toString("base64");
  let userId = "";
  let otherId = "";

  beforeAll(async () => {
    await runMigrations(url as string);
    await db.execute(
      sql`delete from provider_credentials; delete from app_secrets where key like 'oauth_client:%'`,
    );
    const users = await db
      .insert(schema.users)
      .values([
        { email: `int-${Date.now()}@example.com` },
        { email: `int2-${Date.now()}@example.com` },
      ])
      .returning({ id: schema.users.id });
    userId = users[0]?.id ?? "";
    otherId = users[1]?.id ?? "";
  });
  afterAll(async () => {
    await db.execute(sql`delete from app_secrets where key like 'oauth_client:%'`);
    await db.delete(schema.users).where(eq(schema.users.id, userId));
    await db.delete(schema.users).where(eq(schema.users.id, otherId));
    await close();
  });

  it("stores tokens sealed and bound to their user", async () => {
    await saveIntegration(db, master, userId, "plaud", tokens, {
      cursor: "2026-11-28T00:00:00.000Z",
    });
    const row = await db.query.integrations.findFirst({
      where: eq(schema.integrations.userId, userId),
    });
    expect(row?.encryptedTokens.startsWith("e1.")).toBe(true);
    const dump = JSON.stringify(await db.execute(sql`select * from integrations`));
    expect(dump).not.toContain("SECRET");
    expect(openIntegrationTokens(row as never, master)).toEqual(tokens);
    // Copying the ciphertext to another user's row must not decrypt.
    expect(() =>
      openIntegrationTokens({ ...(row as never as object), userId: otherId } as never, master),
    ).toThrow();
  });

  it("updates rotated tokens without touching cursor or status", async () => {
    await updateIntegrationTokens(db, master, userId, "plaud", {
      ...tokens,
      accessToken: "plaud-access-SECRET-2",
    });
    const row = await db.query.integrations.findFirst({
      where: eq(schema.integrations.userId, userId),
    });
    expect(row?.cursor).toBe("2026-11-28T00:00:00.000Z");
    expect(row?.status).toBe("active");
    expect(openIntegrationTokens(row as never, master).accessToken).toBe("plaud-access-SECRET-2");
  });

  it("keeps the OAuth client per redirect URI", async () => {
    await saveOAuthClient(db, master, "plaud", "https://a.example/cb", "client-A");
    expect(await getOAuthClient(db, master, "plaud", "https://a.example/cb")).toBe("client-A");
    expect(await getOAuthClient(db, master, "plaud", "https://b.example/cb")).toBeNull();
  });

  it("re-seals tokens and clients when the master key rotates", async () => {
    const next = randomBytes(32).toString("base64");
    await db.execute(sql`delete from app_secrets where key not like 'oauth_client:%'`);
    await rotateMasterKey(db, master, next);
    const row = await db.query.integrations.findFirst({
      where: eq(schema.integrations.userId, userId),
    });
    expect(openIntegrationTokens(row as never, next).refreshToken).toBe("plaud-refresh-SECRET-1");
    expect(() => openIntegrationTokens(row as never, master)).toThrow();
    expect(await getOAuthClient(db, next, "plaud", "https://a.example/cb")).toBe("client-A");
  });
});

import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteProviderKey, resolveAiConfig, rotateMasterKey, saveProviderKey } from "./ai-config";
import { createDb } from "./client";
import { runMigrations } from "./migrate";
import * as schema from "./schema";

// Integration test: runs only with TEST_DATABASE_URL (e.g. `pnpm db:up`, then
// TEST_DATABASE_URL=postgres://ont:ont@localhost:5432/opennotetaker pnpm test).
const url = process.env.TEST_DATABASE_URL;

/** Drizzle wraps Postgres errors ("Failed query…"); the database message is in `cause`. */
async function pgError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "no error";
  } catch (err) {
    return String((err as { cause?: { message?: string } }).cause?.message ?? err);
  }
}
const master = randomBytes(32).toString("base64");
const defaults = {
  llmProvider: "anthropic" as const,
  llmModel: "claude-sonnet-5-5",
  transcriptionProvider: "mistral" as const,
  transcriptionModel: "voxtral-small-transcribe-3",
};

describe.skipIf(!url)("provider key store (Postgres)", () => {
  const { db, close } = url ? createDb(url, { max: 2 }) : ({} as ReturnType<typeof createDb>);
  let userId = "";

  beforeAll(async () => {
    await runMigrations(url as string);
    await db.execute(sql`delete from provider_credentials; delete from ai_settings`);
    const [u] = await db
      .insert(schema.users)
      .values({ email: `keys-${Date.now()}@example.com` })
      .returning({ id: schema.users.id });
    userId = u?.id ?? "";
  });
  afterAll(async () => {
    await db.execute(sql`delete from provider_credentials; delete from ai_settings`);
    await db.delete(schema.users).where(eq(schema.users.id, userId));
    await close();
  });

  it("stores keys sealed, resolves them and never keeps plaintext in the database", async () => {
    await saveProviderKey(db, "anthropic", "sk-ant-api03-test-key-ABCD", master, userId);
    const row = await db.query.providerCredentials.findFirst();
    expect(row?.sealedKey).not.toContain("sk-ant");
    expect(row?.hint).toBe("…ABCD");

    const cfg = await resolveAiConfig(db, {}, master, defaults);
    expect(cfg.llm).toMatchObject({
      provider: "anthropic",
      apiKey: "sk-ant-api03-test-key-ABCD",
      source: "settings",
    });
    expect(cfg.transcription).toMatchObject({ provider: "mistral", apiKey: null, source: null });

    const audit = await db.query.auditLog.findMany();
    expect(
      audit.some((a) => a.action === "provider_key.saved" && !a.target?.includes("sk-ant")),
    ).toBe(true);
  });

  it("gives env keys precedence and follows the admin's provider choice", async () => {
    await db
      .insert(schema.aiSettings)
      .values({ id: 1, transcriptionProvider: "elevenlabs", transcriptionModel: "scribe_v3" });
    const cfg = await resolveAiConfig(db, { ELEVENLABS_API_KEY: "xi-env" }, master, defaults);
    expect(cfg.transcription).toMatchObject({
      provider: "elevenlabs",
      model: "scribe_v3",
      apiKey: "xi-env",
      source: "env",
    });
  });

  it("turns hybrid on only when chosen AND both speech-to-text keys exist", async () => {
    const withModels = {
      ...defaults,
      transcriptionModels: { mistral: "voxtral-small-transcribe-3", elevenlabs: "scribe_v3" },
    };
    await db
      .update(schema.aiSettings)
      .set({
        transcriptionProvider: "mistral",
        transcriptionModel: "voxtral-small-transcribe-3",
        transcriptionMode: "hybrid",
      })
      .where(sql`id = 1`);
    // Only Mistral: no secondary, so hybrid degrades to single.
    const one = await resolveAiConfig(db, { MISTRAL_API_KEY: "m-env" }, master, withModels);
    expect(one.transcriptionSecondary).toBeNull();
    expect(one.transcriptionMode).toBe("single");
    // Both keys: ElevenLabs becomes the secondary with its recommended model.
    const both = await resolveAiConfig(
      db,
      { MISTRAL_API_KEY: "m-env", ELEVENLABS_API_KEY: "xi-env" },
      master,
      withModels,
    );
    expect(both.transcriptionSecondary).toMatchObject({
      provider: "elevenlabs",
      model: "scribe_v3",
      apiKey: "xi-env",
    });
    expect(both.transcriptionMode).toBe("hybrid");
    // Chosen "single": both keys present, still single.
    await db.update(schema.aiSettings).set({ transcriptionMode: "single" }).where(sql`id = 1`);
    const single = await resolveAiConfig(
      db,
      { MISTRAL_API_KEY: "m-env", ELEVENLABS_API_KEY: "xi-env" },
      master,
      withModels,
    );
    expect(single.transcriptionMode).toBe("single");
    // Leave the settings as the next tests expect them.
    await db
      .update(schema.aiSettings)
      .set({ transcriptionProvider: "elevenlabs", transcriptionModel: "scribe_v3" })
      .where(sql`id = 1`);
  });

  it("refuses a sealed key moved to another provider row", async () => {
    const row = await db.query.providerCredentials.findFirst();
    await db.insert(schema.providerCredentials).values({
      ...(row as typeof schema.providerCredentials.$inferInsert),
      provider: "elevenlabs",
    });
    await expect(resolveAiConfig(db, {}, master, defaults)).rejects.toThrow();
    await db
      .delete(schema.providerCredentials)
      .where(eq(schema.providerCredentials.provider, "elevenlabs"));
  });

  it("keeps the audit log append-only", async () => {
    expect(await pgError(db.execute(sql`delete from audit_log`))).toMatch(/append-only/);
    expect(await pgError(db.execute(sql`update audit_log set action = 'x'`))).toMatch(
      /append-only/,
    );
    expect(await pgError(db.execute(sql`truncate audit_log`))).toMatch(/append-only/);
  });

  it("still lets a deleted user be pseudonymised in the audit log (GDPR)", async () => {
    const [ghost] = await db
      .insert(schema.users)
      .values({ email: `ghost-${Date.now()}@example.com` })
      .returning({ id: schema.users.id });
    await db.insert(schema.auditLog).values({ userId: ghost?.id, action: "test.entry" });
    await db.delete(schema.users).where(eq(schema.users.id, ghost?.id as string));
    const rows = await db.query.auditLog.findMany({
      where: eq(schema.auditLog.action, "test.entry"),
    });
    expect(rows.at(-1)?.userId).toBeNull();
  });

  it("rotates the master key and deletes keys", async () => {
    const next = randomBytes(32).toString("base64");
    expect(await rotateMasterKey(db, master, next)).toBe(1);
    await expect(resolveAiConfig(db, {}, master, defaults)).rejects.toThrow();
    const cfg = await resolveAiConfig(db, {}, next, defaults);
    expect(cfg.llm.apiKey).toBe("sk-ant-api03-test-key-ABCD");
    await deleteProviderKey(db, "anthropic", userId);
    expect((await resolveAiConfig(db, {}, next, defaults)).llm.apiKey).toBeNull();
  });
});

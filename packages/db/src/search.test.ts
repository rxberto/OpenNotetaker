import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./client";
import { runMigrations } from "./migrate";
import * as schema from "./schema";
import { rankRecordings } from "./search";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("rankRecordings (Postgres full-text search)", () => {
  const { db, close } = url ? createDb(url, { max: 2 }) : ({} as ReturnType<typeof createDb>);
  let userId = "";
  let otherId = "";
  const ids: Record<string, string> = {};

  async function recording(owner: string, key: string, text: string) {
    const [r] = await db
      .insert(schema.recordings)
      .values({
        userId: owner,
        source: "upload",
        externalId: `${key}-${Date.now()}`,
        status: "done",
      })
      .returning({ id: schema.recordings.id });
    const id = r?.id ?? "";
    await db.insert(schema.transcripts).values({
      recordingId: id,
      provider: "test",
      model: "test",
      text,
      segments: [{ start: 0, end: 5, speaker: "S1", text }],
    });
    ids[key] = id;
  }

  beforeAll(async () => {
    await runMigrations(url as string);
    const users = await db
      .insert(schema.users)
      .values([
        { email: `search-${Date.now()}@example.com` },
        { email: `search-other-${Date.now()}@example.com` },
      ])
      .returning({ id: schema.users.id });
    userId = users[0]?.id ?? "";
    otherId = users[1]?.id ?? "";
    await recording(
      userId,
      "erp",
      "La integración con el ERP tiene que estar entregada antes de enero.",
    );
    await recording(userId, "class", "Hoy en clase vimos derivadas e integrales por partes.");
    await recording(otherId, "foreign", "Integraciones con el ERP de otra empresa.");
  });
  afterAll(async () => {
    await db.delete(schema.users).where(eq(schema.users.id, userId));
    await db.delete(schema.users).where(eq(schema.users.id, otherId));
    await close();
  });

  it("fills the generated search column and matches inflected words (spanish stemming)", async () => {
    const ranked = await rankRecordings(db, userId, "¿Qué se dijo de las integraciones?");
    expect(ranked[0]?.recordingId).toBe(ids.erp);
  });

  it("ranks the most relevant recording first and never returns other users' recordings", async () => {
    const ranked = await rankRecordings(db, userId, "derivadas en clase");
    expect(ranked[0]?.recordingId).toBe(ids.class);
    const all = await rankRecordings(db, userId, "ERP integración derivadas", 10);
    expect(all.map((r) => r.recordingId)).not.toContain(ids.foreign);
  });

  it("ranks only within the chosen recordings when the chat is scoped", async () => {
    const scoped = await rankRecordings(db, userId, "ERP integración derivadas", 10, [
      ids.class as string,
    ]);
    expect(scoped.map((r) => r.recordingId)).toEqual([ids.class]);
    const two = await rankRecordings(db, userId, "ERP integración derivadas", 10, [
      ids.class as string,
      ids.erp as string,
    ]);
    expect(two).toHaveLength(2);
  });

  it("returns nothing for empty or stopword-only questions", async () => {
    expect(await rankRecordings(db, userId, "¿y?")).toEqual([]);
  });
});

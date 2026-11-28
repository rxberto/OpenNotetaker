import { describe, expect, it } from "vitest";
import { EnvValidationError, loadWebEnv, loadWorkerEnv } from "./env";

const key = Buffer.alloc(32, 7).toString("base64");

const base = {
  DATABASE_URL: "postgres://ont:secret@localhost:5432/opennotetaker",
  APP_ENCRYPTION_KEY: key,
};

const web = {
  ...base,
  AUTH_SECRET: "x".repeat(32),
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "secret",
  ALLOWED_EMAILS: " Ana@Example.com, bob@example.com ,",
};

describe("loadWebEnv", () => {
  it("parses a valid env and normalizes ALLOWED_EMAILS", () => {
    const env = loadWebEnv(web);
    expect(env.ALLOWED_EMAILS).toEqual(["ana@example.com", "bob@example.com"]);
    expect(env.NODE_ENV).toBe("development");
    expect(env.DEFAULT_TIMEZONE).toBe("Europe/Madrid");
    expect(env.AUTH_URL).toBeUndefined();
    expect(env.MAX_UPLOAD_MB).toBe(500);
    expect(env.STORAGE_DIR).toBe("/data");
  });

  it("rejects invalid emails", () => {
    expect(() => loadWebEnv({ ...web, ALLOWED_EMAILS: "not-an-email" })).toThrow(
      EnvValidationError,
    );
  });

  it("rejects an encryption key that is not 32 bytes", () => {
    const short = Buffer.alloc(16).toString("base64");
    expect(() => loadWebEnv({ ...web, APP_ENCRYPTION_KEY: short })).toThrow(/APP_ENCRYPTION_KEY/);
  });

  it("rejects non-postgres database URLs", () => {
    expect(() => loadWebEnv({ ...web, DATABASE_URL: "mysql://localhost/db" })).toThrow(
      /DATABASE_URL/,
    );
  });

  it("never includes secret values in the error message", () => {
    try {
      loadWebEnv({ ...web, AUTH_SECRET: "short-secret-value" });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toContain("AUTH_SECRET");
      expect((e as Error).message).not.toContain("short-secret-value");
    }
  });
});

describe("loadWorkerEnv", () => {
  it("boots without provider keys and treats empty strings as unset", () => {
    const env = loadWorkerEnv({ ...base, MISTRAL_API_KEY: "" });
    expect(env.MISTRAL_API_KEY).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
  });

  it("defaults to live providers, Voxtral Small and Sonnet 5.5", () => {
    const env = loadWorkerEnv(base);
    expect(env.AI_PROVIDERS).toBe("live");
    expect(env.MISTRAL_TRANSCRIBE_MODEL).toBe("voxtral-small-transcribe-3");
    expect(env.ANTHROPIC_ANALYSIS_MODEL).toBe("claude-sonnet-5-5");
    expect(env.USD_TO_EUR).toBe(0.9);
  });

  it("requires DATABASE_URL", () => {
    expect(() => loadWorkerEnv({ APP_ENCRYPTION_KEY: key })).toThrow(/DATABASE_URL/);
  });
});

describe("transcription provider selection", () => {
  it("defaults to Mistral and accepts ElevenLabs", () => {
    expect(loadWorkerEnv(base).TRANSCRIPTION_PROVIDER).toBe("mistral");
    const env = loadWorkerEnv({ ...base, TRANSCRIPTION_PROVIDER: "elevenlabs" });
    expect(env.TRANSCRIPTION_PROVIDER).toBe("elevenlabs");
    expect(env.ELEVENLABS_STT_MODEL).toBe("scribe_v3");
    expect(() => loadWorkerEnv({ ...base, TRANSCRIPTION_PROVIDER: "whisper" })).toThrow();
  });
});

describe("secrets from files", () => {
  it("reads APP_ENCRYPTION_KEY_FILE when the variable itself is not set", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const dir = mkdtempSync(path.join(tmpdir(), "ont-secret-"));
    const file = path.join(dir, "key");
    writeFileSync(file, `${key}\n`);
    const env = loadWorkerEnv({ DATABASE_URL: base.DATABASE_URL, APP_ENCRYPTION_KEY_FILE: file });
    expect(env.APP_ENCRYPTION_KEY).toBe(key);
  });

  it("parses ADMIN_EMAILS as an optional normalized list", () => {
    expect(loadWebEnv(web).ADMIN_EMAILS).toBeUndefined();
    expect(loadWebEnv({ ...web, ADMIN_EMAILS: "Boss@Example.com" }).ADMIN_EMAILS).toEqual([
      "boss@example.com",
    ]);
  });
});

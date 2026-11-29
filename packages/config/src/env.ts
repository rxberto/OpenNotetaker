import { readFileSync } from "node:fs";
import { z } from "zod";

type EnvSource = Record<string, string | undefined>;

const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);
const optionalString = z.preprocess(emptyToUndefined, z.string().min(1).optional());

/** 32 random bytes encoded in base64 (`openssl rand -base64 32`). */
const encryptionKey = z
  .string()
  .min(1, "APP_ENCRYPTION_KEY is required")
  .refine((v) => Buffer.from(v, "base64").length === 32, {
    message: "APP_ENCRYPTION_KEY must be 32 bytes encoded in base64 (openssl rand -base64 32)",
  });

const emailList = z
  .string()
  .min(1, "ALLOWED_EMAILS must contain at least one email")
  .transform((v) =>
    v
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  )
  .pipe(z.array(z.email()).min(1, "ALLOWED_EMAILS must contain at least one email"));

export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  APP_ENCRYPTION_KEY: encryptionKey,
  DEFAULT_TIMEZONE: z.string().default("Europe/Madrid"),
  /** Audio storage root, a volume shared by web and worker. */
  STORAGE_DIR: z.string().default("/data"),
});

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

export const webEnvSchema = baseEnvSchema.extend({
  FFPROBE_PATH: z.string().default("ffprobe"),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  AUTH_URL: z.preprocess(emptyToUndefined, z.url().optional()),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  ALLOWED_EMAILS: emailList,
  /** Who can manage AI providers and API keys. Empty = the first user who signed in. */
  ADMIN_EMAILS: z.preprocess(emptyToUndefined, emailList.optional()),
  MAX_UPLOAD_MB: positiveInt(500),
  INGEST_RATE_LIMIT_PER_HOUR: positiveInt(30),
});

export const workerEnvSchema = baseEnvSchema.extend({
  /** `live` calls the AI APIs; `fixtures` returns a bundled sample meeting (dev, e2e, demos). */
  AI_PROVIDERS: z.enum(["live", "fixtures"]).default("live"),
  /** Speech-to-text provider: Mistral Voxtral (default) or ElevenLabs Scribe. */
  TRANSCRIPTION_PROVIDER: z.enum(["mistral", "elevenlabs"]).default("mistral"),
  // The worker boots without keys; recordings then fail with a clear "not configured" error.
  MISTRAL_API_KEY: optionalString,
  MISTRAL_TRANSCRIBE_MODEL: z.string().default("voxtral-small-transcribe-3"),
  ELEVENLABS_API_KEY: optionalString,
  ELEVENLABS_STT_MODEL: z.string().default("scribe_v3"),
  ANTHROPIC_API_KEY: optionalString,
  ANTHROPIC_ANALYSIS_MODEL: z.string().default("claude-sonnet-5-5"),
  /** Providers bill in USD; costs are stored in EUR with this rate. */
  USD_TO_EUR: z.coerce.number().positive().default(0.9),
  FFMPEG_PATH: z.string().default("ffmpeg"),
  /** Speaker-embedding model for "recognise my voice" (bundled in the Docker image). */
  VOICE_MODEL_PATH: z.string().default("/app/models/voxceleb_resnet34.onnx"),
  FFPROBE_PATH: z.string().default("ffprobe"),
  /** How often connected Plaud accounts are checked for new recordings (minutes). */
  PLAUD_POLL_MINUTES: z.coerce.number().int().min(1).max(60).default(5),
  /** Max size of an imported recording (same limit as uploads). */
  MAX_UPLOAD_MB: positiveInt(500),
  /** Same OAuth client as the sign-in: the worker refreshes the Google Drive tokens with it. */
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  /** Nightly encrypted pg_dump (cron, in DEFAULT_TIMEZONE). "off" disables it. */
  BACKUP_CRON: z.string().default("30 3 * * *"),
  /** Where the encrypted backups are kept (a volume mounted only in the worker). */
  BACKUP_DIR: z.string().default("/backups"),
  /** Optional dedicated backup key; empty = derived from APP_ENCRYPTION_KEY (HKDF). */
  BACKUP_ENCRYPTION_KEY: z.preprocess(emptyToUndefined, encryptionKey.optional()),
  PG_DUMP_PATH: z.string().default("pg_dump"),
  PG_RESTORE_PATH: z.string().default("pg_restore"),
});

export type BaseEnv = z.infer<typeof baseEnvSchema>;
export type WebEnv = z.infer<typeof webEnvSchema>;
export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export class EnvValidationError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join("\n")}`);
    this.name = "EnvValidationError";
  }
}

/**
 * `<NAME>_FILE` support (Docker/Kubernetes secrets): the value is read from that file so the
 * secret never appears in the process environment listing or in compose files.
 */
const FILE_VARS = [
  "APP_ENCRYPTION_KEY",
  "AUTH_SECRET",
  "GOOGLE_CLIENT_SECRET",
  "BACKUP_ENCRYPTION_KEY",
] as const;

export function resolveFileVars(source: EnvSource): EnvSource {
  const out = { ...source };
  for (const name of FILE_VARS) {
    const file = source[`${name}_FILE`];
    if (!out[name] && file) {
      try {
        out[name] = readFileSync(file, "utf8").trim();
      } catch {
        throw new EnvValidationError([`${name}_FILE: cannot read the secret file`]);
      }
    }
  }
  return out;
}

function parseEnv<S extends z.ZodType>(schema: S, source: EnvSource): z.infer<S> {
  const result = schema.safeParse(resolveFileVars(source));
  if (!result.success) {
    // Only variable names and messages: never echo values, they may be secrets.
    throw new EnvValidationError(
      result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    );
  }
  return result.data;
}

export const loadBaseEnv = (source: EnvSource = process.env) => parseEnv(baseEnvSchema, source);
export const loadWebEnv = (source: EnvSource = process.env) => parseEnv(webEnvSchema, source);
export const loadWorkerEnv = (source: EnvSource = process.env) => parseEnv(workerEnvSchema, source);

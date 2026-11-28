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
});

export const webEnvSchema = baseEnvSchema.extend({
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  AUTH_URL: z.preprocess(emptyToUndefined, z.url().optional()),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  ALLOWED_EMAILS: emailList,
});

export const workerEnvSchema = baseEnvSchema.extend({
  // Providers are wired in phase 1; the worker boots without them in phase 0.
  MISTRAL_API_KEY: optionalString,
  ANTHROPIC_API_KEY: optionalString,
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

function parseEnv<S extends z.ZodType>(schema: S, source: EnvSource): z.infer<S> {
  const result = schema.safeParse(source);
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

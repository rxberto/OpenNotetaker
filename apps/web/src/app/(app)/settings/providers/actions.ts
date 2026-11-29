"use server";

import { loadBaseEnv } from "@opennotetaker/config";
import {
  deleteBillingKey,
  deleteProviderKey,
  saveBillingKey,
  saveProviderKey,
  schema,
} from "@opennotetaker/db";
import { adminClient, billingErrorReason, verifyProviderKey } from "@opennotetaker/providers";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AdminError, adminUserIds, requireAdmin } from "@/lib/server/admin";
import { sendAdminAlert, sendBillingSync } from "@/lib/server/queue";
import { RateLimiter } from "@/lib/server/tokens";
import { MODELS } from "./models";

type Result = { ok: true } | { ok: false; error: string };

const fail = (err: unknown): Result => {
  if (err instanceof AdminError) return { ok: false, error: err.code };
  if (err instanceof z.ZodError) return { ok: false, error: "invalid" };
  if (err instanceof RateLimitedError) return { ok: false, error: "rate_limited" };
  return { ok: false, error: "error" };
};

const KeyProvider = z.enum(["anthropic", "mistral", "elevenlabs"]);
// Reasonable bounds for any provider key; no whitespace or control characters.
const ApiKey = z
  .string()
  .trim()
  .min(20)
  .max(300)
  .regex(/^[\x21-\x7e]+$/);

const Choice = z
  .object({
    llmProvider: z.literal("anthropic"),
    llmModel: z.string(),
    transcriptionProvider: z.enum(["mistral", "elevenlabs"]),
    transcriptionModel: z.string(),
    monthlyBudgetEur: z.number().min(0).max(100_000).nullable(),
    transcriptionMode: z.enum(["single", "hybrid"]).default("single"),
  })
  .refine((c) => MODELS.anthropic.some((m) => m.id === c.llmModel), { message: "model" })
  .refine((c) => MODELS[c.transcriptionProvider].some((m) => m.id === c.transcriptionModel), {
    message: "model",
  });

export async function saveAiChoice(input: z.input<typeof Choice>): Promise<Result> {
  try {
    const { userId } = await requireAdmin({ stepUp: true });
    assertChangeAllowed(userId);
    const c = Choice.parse(input);
    const values = { ...c, updatedBy: userId };
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx
        .insert(schema.aiSettings)
        .values({ id: 1, ...values })
        .onConflictDoUpdate({ target: schema.aiSettings.id, set: values });
      await tx.insert(schema.auditLog).values({
        userId,
        action: "ai_settings.updated",
        target: `${c.llmProvider}/${c.llmModel} · ${c.transcriptionProvider}/${c.transcriptionModel} (${c.transcriptionMode}) · ${c.monthlyBudgetEur ?? "∞"} €`,
      });
    });
    await alertAdmins(
      `Se han cambiado los proveedores de IA (${c.llmModel} · ${c.transcriptionProvider}). Si no has sido tú, revisa Ajustes ya.`,
    );
    revalidatePath("/settings/providers");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Saves a key (envelope-encrypted) and immediately verifies it. The key never comes back. */
export async function saveKey(
  provider: string,
  apiKey: string,
): Promise<Result & { verified?: boolean }> {
  try {
    const { userId } = await requireAdmin({ stepUp: true });
    assertChangeAllowed(userId);
    const p = KeyProvider.parse(provider);
    const key = ApiKey.parse(apiKey);
    const db = getDb();
    await saveProviderKey(db, p, key, loadBaseEnv().APP_ENCRYPTION_KEY, userId);
    const result = await verifyProviderKey(p, key);
    await db
      .update(schema.providerCredentials)
      .set({ lastVerifiedAt: new Date(), lastVerifiedOk: result.ok })
      .where(eq(schema.providerCredentials.provider, p));
    await alertAdmins(
      `Se ha guardado una clave nueva de ${p}. Si no has sido tú, revisa Ajustes ya.`,
    );
    revalidatePath("/settings/providers");
    return { ok: true, verified: result.ok };
  } catch (err) {
    return fail(err);
  }
}

let testLimiter: RateLimiter | undefined;
let changeLimiter: RateLimiter | undefined;

/** Sensitive changes: at most 10 per 10 minutes per admin. */
function assertChangeAllowed(userId: string) {
  changeLimiter ??= new RateLimiter(10, 10 * 60_000);
  if (!changeLimiter.allow(userId)) throw new RateLimitedError();
}

class RateLimitedError extends Error {}

/** Every admin gets a push so an unexpected change is noticed immediately. */
async function alertAdmins(body: string) {
  await sendAdminAlert(await adminUserIds(), "Cambio de seguridad en OpenNotetaker", body).catch(
    () => {},
  );
}

/** Re-checks a stored key (rate-limited: it calls the provider). */
export async function testKey(provider: string): Promise<Result & { reason?: string }> {
  try {
    const { userId } = await requireAdmin();
    const p = KeyProvider.parse(provider);
    testLimiter ??= new RateLimiter(10, 60_000);
    if (!testLimiter.allow(userId)) return { ok: false, error: "rate_limited" };
    const { resolveAiConfig } = await import("@opennotetaker/db");
    const db = getDb();
    const config = await resolveAiConfig(db, process.env, loadBaseEnv().APP_ENCRYPTION_KEY, {
      llmProvider: "anthropic",
      llmModel: "claude-sonnet-5-5",
      transcriptionProvider: p === "anthropic" ? "mistral" : p,
      transcriptionModel: "",
    });
    const target = p === "anthropic" ? config.llm : config.transcription;
    if (!target.apiKey || target.provider !== p) return { ok: false, error: "missing" };
    const result = await verifyProviderKey(p, target.apiKey);
    if (target.source === "settings") {
      await db
        .update(schema.providerCredentials)
        .set({ lastVerifiedAt: new Date(), lastVerifiedOk: result.ok })
        .where(eq(schema.providerCredentials.provider, p));
    }
    revalidatePath("/settings/providers");
    return result.ok ? { ok: true } : { ok: false, error: "verify", reason: result.reason };
  } catch (err) {
    return fail(err);
  }
}

export async function removeKey(provider: string): Promise<Result> {
  try {
    const { userId } = await requireAdmin({ stepUp: true });
    assertChangeAllowed(userId);
    const p = KeyProvider.parse(provider);
    await deleteProviderKey(getDb(), p, userId);
    await alertAdmins(`Se ha eliminado la clave de ${p}. Si no has sido tú, revisa Ajustes ya.`);
    revalidatePath("/settings/providers");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Step-up: a fresh Google sign-in (forces the account prompt) before touching keys. */
export async function reauthenticate() {
  const { signIn } = await import("@/auth");
  await signIn("google", { redirectTo: "/settings/providers" }, { prompt: "login" });
}

/**
 * Anthropic Admin API key, used ONLY to read the real billed spend (Usage and Cost Analytics).
 * Verified before saving; sealed like the other keys; never shown again.
 */
const AdminKey = z
  .string()
  .trim()
  .regex(/^sk-ant-admin[\x21-\x7e]{10,280}$/);

export async function saveBillingKeyAction(
  adminKey: string,
): Promise<Result & { reason?: string }> {
  try {
    const { userId } = await requireAdmin({ stepUp: true });
    assertChangeAllowed(userId);
    const key = AdminKey.parse(adminKey);
    try {
      await adminClient(key).beta.organization.retrieve();
    } catch (err) {
      return { ok: false, error: "verify", reason: billingErrorReason(err) };
    }
    await saveBillingKey(getDb(), "anthropic", key, loadBaseEnv().APP_ENCRYPTION_KEY, userId);
    await sendBillingSync();
    await alertAdmins(
      "Se ha conectado una clave de administración de Anthropic (solo lectura del gasto). Si no has sido tú, revisa Ajustes ya.",
    );
    revalidatePath("/settings/providers");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

export async function removeBillingKeyAction(): Promise<Result> {
  try {
    const { userId } = await requireAdmin({ stepUp: true });
    assertChangeAllowed(userId);
    await deleteBillingKey(getDb(), "anthropic", userId);
    revalidatePath("/settings/providers");
    revalidatePath("/usage");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

let syncLimiter: RateLimiter | undefined;

export async function syncBillingNowAction(): Promise<Result> {
  try {
    const { userId } = await requireAdmin();
    syncLimiter ??= new RateLimiter(5, 10 * 60_000);
    if (!syncLimiter.allow(userId)) return { ok: false, error: "rate_limited" };
    await sendBillingSync();
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

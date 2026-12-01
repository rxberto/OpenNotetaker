"use server";

import path from "node:path";
import { validSpan } from "@opennotetaker/audio";
import { schema } from "@opennotetaker/db";
import { ANALYSIS_PROMPT_VERSION, PERSONAS } from "@opennotetaker/prompts";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { createHighlight } from "@/lib/server/highlights";
import { enqueue, sendRetranscribe, sendTrim, sendVoiceEnroll } from "@/lib/server/queue";
import { currentUserId } from "@/lib/server/session";
import { getStorage } from "@/lib/server/storage";
import { sttProviderAvailable } from "@/lib/server/stt";
import { generateIngestToken } from "@/lib/server/tokens";

async function requireUser() {
  const userId = await currentUserId();
  if (!userId) redirect("/login");
  return userId;
}

const uuid = z.uuid();

async function ownRecording(userId: string, id: string) {
  if (!uuid.safeParse(id).success) return null;
  return getDb().query.recordings.findFirst({
    where: and(eq(schema.recordings.id, id), eq(schema.recordings.userId, userId)),
  });
}

/** Deletes the recording and everything derived from it (cascade) plus its audio files. */
export async function deleteRecording(id: string) {
  const userId = await requireUser();
  const rec = await ownRecording(userId, id);
  if (!rec) return;
  await getDb().delete(schema.recordings).where(eq(schema.recordings.id, rec.id));
  if (rec.audioRef) {
    // The recording's own folder (audio + photos), and only when the layout is exactly
    // <user>/<recording>/…: anything else deletes just the audio file, never more.
    const folder = path.posix.dirname(rec.audioRef);
    await getStorage()
      .delete(folder === `${rec.userId}/${rec.id}` ? folder : rec.audioRef)
      .catch(() => {});
  }
  revalidatePath("/", "layout");
  redirect("/");
}

/** Re-runs from the first missing step; finished steps are skipped by the worker. */
export async function retryRecording(id: string) {
  const userId = await requireUser();
  const rec = await ownRecording(userId, id);
  if (!rec || (rec.status !== "failed" && rec.status !== "quota_blocked")) return;
  const hasTranscript = await getDb().query.transcripts.findFirst({
    where: eq(schema.transcripts.recordingId, rec.id),
    columns: { id: true },
  });
  const step = hasTranscript ? "analyze" : "transcribe";
  await getDb()
    .update(schema.recordings)
    .set({ status: hasTranscript ? "transcribed" : "stored", errorKind: null, errorMsg: null })
    .where(eq(schema.recordings.id, rec.id));
  await enqueue(step, rec.id, `${step}:retry:${Date.now()}`);
  revalidatePath(`/recordings/${rec.id}`);
}

/** Re-runs the analysis with the current prompt version (the user pays one more LLM call). */
export async function reanalyzeRecording(id: string) {
  const userId = await requireUser();
  const rec = await ownRecording(userId, id);
  if (rec?.status !== "done") return;
  await enqueue("analyze", rec.id, `analyze:${ANALYSIS_PROMPT_VERSION}`);
  revalidatePath(`/recordings/${rec.id}`);
}

export async function setActionItemDone(itemId: string, done: boolean) {
  const userId = await requireUser();
  if (!uuid.safeParse(itemId).success) return;
  const db = getDb();
  const item = await db
    .select({ id: schema.actionItems.id, recordingId: schema.actionItems.recordingId })
    .from(schema.actionItems)
    .innerJoin(schema.recordings, eq(schema.recordings.id, schema.actionItems.recordingId))
    .where(and(eq(schema.actionItems.id, itemId), eq(schema.recordings.userId, userId)));
  if (!item[0]) return;
  await db
    .update(schema.actionItems)
    .set({ status: done ? "done" : "open" })
    .where(eq(schema.actionItems.id, itemId));
  revalidatePath(`/recordings/${item[0].recordingId}`);
  revalidatePath("/tasks");
}

export async function renameRecording(id: string, title: string) {
  const userId = await requireUser();
  const clean = title.trim().slice(0, 120);
  const rec = await ownRecording(userId, id);
  if (!rec || !clean) return;
  await getDb()
    .update(schema.recordings)
    .set({ title: clean })
    .where(eq(schema.recordings.id, rec.id));
  revalidatePath("/", "layout");
}

const SttProvider = z.enum(["mistral", "elevenlabs"]);

/**
 * Transcribes the recording again with the other provider (it costs that transcription once
 * more). The analysis is redone on the new text; ticked tasks stay ticked; speaker names reset.
 */
export async function retranscribeRecording(id: string, provider: string) {
  const userId = await requireUser();
  const rec = await ownRecording(userId, id);
  const p = SttProvider.safeParse(provider);
  if (!rec || !p.success || !["done", "failed"].includes(rec.status)) return;
  if (!(await sttProviderAvailable(p.data))) return;
  await getDb()
    .update(schema.recordings)
    .set({ status: "stored", errorKind: null, errorMsg: null })
    .where(eq(schema.recordings.id, rec.id));
  await sendRetranscribe(rec.id, p.data);
  revalidatePath(`/recordings/${rec.id}`);
}

/**
 * Explicit consent: "this speaker is me, remember my voice". The worker computes the user's own
 * voiceprint from that speaker's audio (locally, sealed at rest) and names them in new recordings.
 */
export async function rememberMyVoice(id: string, label: string) {
  const userId = await requireUser();
  const rec = await ownRecording(userId, id);
  if (!rec || !SpeakerLabel.safeParse(label).success) return;
  await sendVoiceEnroll(userId, rec.id, label);
  await getDb()
    .insert(schema.auditLog)
    .values({ userId, action: "voiceprint.requested", target: rec.id });
  revalidatePath("/settings");
}

/** Deletes the user's voiceprint for good (names already given stay as they are). */
export async function forgetMyVoice() {
  const userId = await requireUser();
  await getDb()
    .update(schema.userSettings)
    .set({ voiceprint: null, voiceprintAt: null })
    .where(eq(schema.userSettings.userId, userId));
  await getDb()
    .insert(schema.auditLog)
    .values({ userId, action: "voiceprint.deleted", target: userId });
  revalidatePath("/settings");
}

/** Pins a recording to the top of the lists (or unpins it). */
export async function pinRecording(id: string, pinned: boolean) {
  const userId = await requireUser();
  const rec = await ownRecording(userId, id);
  if (!rec) return;
  await getDb()
    .update(schema.recordings)
    .set({ pinnedAt: pinned ? new Date() : null })
    .where(eq(schema.recordings.id, rec.id));
  revalidatePath("/", "layout");
}

const SpeakerLabel = z.string().regex(/^[\w.-]{1,40}$/);

/**
 * Names a speaker of this recording ("" or null clears it, back to the AI's suggestion).
 * Applies everywhere: transcript, analytics, PDF, Drive notes and the chat.
 */
export async function renameSpeaker(id: string, label: string, name: string | null) {
  const userId = await requireUser();
  const rec = await ownRecording(userId, id);
  if (!rec || !SpeakerLabel.safeParse(label).success) return;
  const clean = (name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  const names = { ...(rec.speakerNames ?? {}) };
  if (clean) names[label] = clean;
  else delete names[label];
  await getDb()
    .update(schema.recordings)
    .set({ speakerNames: names })
    .where(eq(schema.recordings.id, rec.id));
  revalidatePath(`/recordings/${rec.id}`);
}

/**
 * Returns the token once; only its hash is stored. `scope` limits it: "ingest" only uploads
 * audio, "mcp" only reads (the Claude connector).
 */
export async function createIngestToken(
  label: string,
  scope: "ingest" | "mcp" = "ingest",
): Promise<{ token: string } | null> {
  const userId = await requireUser();
  if (scope !== "ingest" && scope !== "mcp") return null;
  const fallback = scope === "mcp" ? "Claude" : "Atajo de iOS";
  const clean = label.trim().slice(0, 60) || fallback;
  const { token, hash } = generateIngestToken();
  await getDb()
    .insert(schema.ingestTokens)
    .values({ userId, label: clean, tokenHash: hash, scope });
  await getDb()
    .insert(schema.auditLog)
    .values({ userId, action: `token.${scope}.created`, target: clean });
  revalidatePath("/settings");
  return { token };
}

export async function revokeIngestToken(id: string) {
  const userId = await requireUser();
  if (!uuid.safeParse(id).success) return;
  await getDb()
    .update(schema.ingestTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.ingestTokens.id, id), eq(schema.ingestTokens.userId, userId)));
  revalidatePath("/settings");
}

const ProfileInput = z.object({
  persona: z.enum(PERSONAS).nullable(),
  useCases: z.array(z.string().trim().min(1).max(40)).max(12),
  contextProfile: z.string().max(2000),
  glossary: z.array(z.string().trim().min(1).max(60)).max(100),
  analysisLanguage: z.string().regex(/^[a-z]{2}$/),
});
export type ProfileInput = z.infer<typeof ProfileInput>;

/** Saves the "about you" profile that personalizes every analysis. */
export async function saveProfile(input: ProfileInput, opts: { finishOnboarding?: boolean } = {}) {
  const userId = await requireUser();
  const data = ProfileInput.parse(input);
  const values = { ...data, ...(opts.finishOnboarding ? { onboardedAt: new Date() } : {}) };
  await getDb()
    .insert(schema.userSettings)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: values });
  revalidatePath("/", "layout");
}

export async function skipOnboarding() {
  const userId = await requireUser();
  await getDb()
    .insert(schema.userSettings)
    .values({ userId, onboardedAt: new Date() })
    .onConflictDoUpdate({ target: schema.userSettings.userId, set: { onboardedAt: new Date() } });
  redirect("/");
}

export async function setNotifyOnDone(enabled: boolean) {
  const userId = await requireUser();
  await getDb()
    .update(schema.userSettings)
    .set({ notifyOnDone: enabled })
    .where(eq(schema.userSettings.userId, userId));
  revalidatePath("/settings");
}

const Second = z
  .number()
  .finite()
  .min(0)
  .max(24 * 3600);

/** "Highlight" at the current second of the player (see lib/server/highlights.ts). */
export async function highlightMoment(id: string, t: number) {
  const userId = await requireUser();
  const rec = await ownRecording(userId, id);
  const sec = Second.safeParse(t);
  if (!rec || !sec.success || rec.status !== "done") return { error: "not_ready" as const };
  const result = await createHighlight(userId, rec, sec.data);
  if ("ok" in result) revalidatePath(`/recordings/${rec.id}`);
  return result;
}

export async function deleteHighlight(highlightId: string) {
  const userId = await requireUser();
  if (!uuid.safeParse(highlightId).success) return;
  const H = schema.highlights;
  const [row] = await getDb()
    .delete(H)
    .where(and(eq(H.id, highlightId), eq(H.userId, userId)))
    .returning({ recordingId: H.recordingId });
  if (row) revalidatePath(`/recordings/${row.recordingId}`);
}

/**
 * "Remove a stretch" [start, end) from a finished recording: the worker cuts it out of the audio,
 * the transcript and everything derived, then redoes the analysis. Irreversible.
 */
export async function removeStretch(id: string, start: number, end: number) {
  const userId = await requireUser();
  const rec = await ownRecording(userId, id);
  const a = Second.safeParse(start);
  const b = Second.safeParse(end);
  if (!rec || !a.success || !b.success || rec.status !== "done" || !rec.durationS) return false;
  if (!validSpan(a.data, b.data, rec.durationS)) return false;
  await getDb()
    .update(schema.recordings)
    .set({ status: "analyzing" })
    .where(eq(schema.recordings.id, rec.id));
  await sendTrim(rec.id, a.data, b.data);
  revalidatePath(`/recordings/${rec.id}`);
  return true;
}

/** Removes a photo from the timeline (row and file). */
export async function deletePhoto(photoId: string) {
  const userId = await requireUser();
  if (!uuid.safeParse(photoId).success) return;
  const P = schema.photos;
  const [row] = await getDb()
    .delete(P)
    .where(and(eq(P.id, photoId), eq(P.userId, userId)))
    .returning({ recordingId: P.recordingId, ref: P.ref });
  if (!row) return;
  await getStorage()
    .delete(row.ref)
    .catch(() => {});
  revalidatePath(`/recordings/${row.recordingId}`);
}

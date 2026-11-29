import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { promisify } from "node:util";
import {
  FBANK_BINS,
  fbank,
  matchSelf,
  pickSpeakerSegments,
  speechSeconds,
  type TimedSegment,
  VOICE_MIN_SPEECH_S,
} from "@opennotetaker/audio";
import { openSecret, sealSecret } from "@opennotetaker/core";
import { schema } from "@opennotetaker/db";
import { desc, eq } from "drizzle-orm";
import type { PipelineContext } from "../pipeline/context";

/**
 * "Recognise my voice": the user's own voiceprint (WeSpeaker ResNet34 speaker embedding, run
 * locally with onnxruntime-web/WASM — no external API, no cost). Biometric data: only with the
 * user's explicit consent, only their own voice, sealed at rest, deletable at any time.
 */
const run = promisify(execFile);
const voiceContext = (userId: string) => `voice:${userId}`;

type Ort = typeof import("onnxruntime-web");
let session:
  | Promise<{ ort: Ort; s: import("onnxruntime-web").InferenceSession } | null>
  | undefined;

/** Lazily loads the model once; null when it isn't installed (the feature then does nothing). */
export function loadVoiceModel(modelPath: string) {
  session ??= (async () => {
    if (!existsSync(modelPath)) return null;
    const ort = await import("onnxruntime-web");
    ort.env.wasm.numThreads = 1; // stay gentle on a small shared VPS
    return { ort, s: await ort.InferenceSession.create(modelPath) };
  })();
  return session;
}

/** 16 kHz mono samples (int16 scale) of the given time ranges of a file, via ffmpeg. */
export async function readSegments(
  ffmpeg: string,
  file: string,
  ranges: { start: number; end: number }[],
): Promise<Float32Array> {
  const parts: Float32Array[] = [];
  for (const r of ranges) {
    const { stdout } = await run(
      ffmpeg,
      [
        "-loglevel",
        "error",
        "-ss",
        r.start.toFixed(3),
        "-t",
        (r.end - r.start).toFixed(3),
        "-i",
        file,
        "-ac",
        "1",
        "-ar",
        "16000",
        "-f",
        "s16le",
        "-",
      ],
      { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 },
    );
    const pcm = new Int16Array(stdout.buffer, stdout.byteOffset, Math.floor(stdout.length / 2));
    parts.push(Float32Array.from(pcm));
  }
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export async function embed(
  modelPath: string,
  samples: Float32Array,
): Promise<Float32Array | null> {
  const model = await loadVoiceModel(modelPath);
  if (!model || samples.length < 16000 * 2) return null;
  const { feats, frames } = fbank(samples);
  const out = await model.s.run({
    [model.s.inputNames[0] as string]: new model.ort.Tensor("float32", feats, [
      1,
      frames,
      FBANK_BINS,
    ]),
  });
  return out[model.s.outputNames.at(-1) as string]?.data as Float32Array;
}

export const sealVoiceprint = (v: ArrayLike<number>, masterKey: string, userId: string) =>
  sealSecret(
    JSON.stringify(Array.from(v, (x) => Math.round(x * 1e5) / 1e5)),
    masterKey,
    voiceContext(userId),
  );

export const openVoiceprint = (sealed: string, masterKey: string, userId: string) =>
  JSON.parse(openSecret(sealed, masterKey, voiceContext(userId))) as number[];

/** Enrol: the user said "this speaker is me" in a recording → store their voiceprint. */
export async function enrollVoice(
  ctx: Pick<PipelineContext, "db" | "env" | "log" | "providers">,
  job: { userId: string; recordingId: string; label: string },
): Promise<void> {
  const { db, env, log, providers } = ctx;
  const rec = await db.query.recordings.findFirst({
    where: eq(schema.recordings.id, job.recordingId),
  });
  if (!rec?.audioRef || rec.userId !== job.userId) return;
  const transcript = await db.query.transcripts.findFirst({
    where: eq(schema.transcripts.recordingId, rec.id),
    orderBy: desc(schema.transcripts.createdAt),
  });
  const segments = (transcript?.segments ?? []) as TimedSegment[];
  const picked = pickSpeakerSegments(segments, job.label, 60);
  if (picked.length === 0)
    return log.warn({ recordingId: rec.id }, "voice enroll: no speech for that speaker");
  const samples = await readSegments(
    env.FFMPEG_PATH,
    providers.storage.resolve(rec.audioRef),
    picked,
  );
  const vector = await embed(env.VOICE_MODEL_PATH, samples);
  if (!vector)
    return log.warn({ recordingId: rec.id }, "voice enroll: model unavailable or too little audio");
  await db
    .update(schema.userSettings)
    .set({
      voiceprint: sealVoiceprint(vector, env.APP_ENCRYPTION_KEY, job.userId),
      voiceprintAt: new Date(),
    })
    .where(eq(schema.userSettings.userId, job.userId));
  log.info(
    { recordingId: rec.id, seconds: Math.round(samples.length / 16000) },
    "voiceprint enrolled",
  );
}

/**
 * After transcribing: if the owner enrolled their voice, name the speaker that is clearly them
 * (never overriding a name the user gave). Best effort: any failure is logged and ignored.
 */
export async function nameOwnerByVoice(
  ctx: Pick<PipelineContext, "db" | "env" | "log" | "providers">,
  recordingId: string,
): Promise<void> {
  const { db, env, log, providers } = ctx;
  try {
    const rec = await db.query.recordings.findFirst({
      where: eq(schema.recordings.id, recordingId),
    });
    if (!rec?.audioRef) return;
    const settings = await db.query.userSettings.findFirst({
      where: eq(schema.userSettings.userId, rec.userId),
      columns: { voiceprint: true },
    });
    if (!settings?.voiceprint) return;
    const transcript = await db.query.transcripts.findFirst({
      where: eq(schema.transcripts.recordingId, recordingId),
      orderBy: desc(schema.transcripts.createdAt),
    });
    const segments = (transcript?.segments ?? []) as TimedSegment[];
    const labels = [...new Set(segments.map((s) => s.speaker))].filter(
      (l) => speechSeconds(segments, l) >= VOICE_MIN_SPEECH_S,
    );
    if (labels.length === 0 || !(await loadVoiceModel(env.VOICE_MODEL_PATH))) return;
    const file = providers.storage.resolve(rec.audioRef);
    const speakers = [];
    for (const label of labels) {
      const vector = await embed(
        env.VOICE_MODEL_PATH,
        await readSegments(env.FFMPEG_PATH, file, pickSpeakerSegments(segments, label, 30)),
      );
      if (vector) speakers.push({ label, embedding: vector });
    }
    const match = matchSelf(
      openVoiceprint(settings.voiceprint, env.APP_ENCRYPTION_KEY, rec.userId),
      speakers,
    );
    if (!match)
      return log.info({ recordingId, speakers: speakers.length }, "voice: owner not identified");
    const names = { ...(rec.speakerNames ?? {}) };
    if (names[match.label]) return; // the user already named this speaker
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, rec.userId),
      columns: { name: true },
    });
    names[match.label] = user?.name?.trim() || "Yo";
    await db
      .update(schema.recordings)
      .set({ speakerNames: names })
      .where(eq(schema.recordings.id, recordingId));
    log.info(
      { recordingId, similarity: Math.round(match.similarity * 100) / 100 },
      "voice: owner named",
    );
  } catch (err) {
    log.warn({ recordingId, error: (err as Error).message }, "voice: matching skipped");
  }
}

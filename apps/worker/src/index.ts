import { loadWorkerEnv } from "@opennotetaker/config";
import { createLogger } from "@opennotetaker/core/logger";
import { createDb } from "@opennotetaker/db";
import { runMigrations } from "@opennotetaker/db/migrate";
import { PgBoss } from "pg-boss";
import { adminUserIds } from "./backup/admins";
import { runBackup } from "./backup/run";
import { syncBilling } from "./billing/sync";
import { archiveRecording, unarchiveRecording } from "./drive/archive";
import { ensureVapidKeys, notifyUsers } from "./notify";
import type { PipelineContext } from "./pipeline/context";
import { describePhoto } from "./pipeline/photo";
import { recoverInterrupted } from "./pipeline/recover";
import { markExhausted, runStep } from "./pipeline/run";
import { type TrimJob, trimStep } from "./pipeline/trim";
import { createProviders } from "./providers";
import { type PipelineJob, QUEUES } from "./queues";
import { pollSources } from "./sources/plaud";
import { enrollVoice } from "./voice/voiceprint";

const log = createLogger("worker");
const env = loadWorkerEnv();

// Single worker instance: it owns schema migrations so `docker compose up -d` is enough.
await runMigrations(env.DATABASE_URL);
log.info("migrations applied");

const { db, close } = createDb(env.DATABASE_URL, { max: 5 });
const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: "pgboss" });
boss.on("error", (err) =>
  log.error({ err: { name: err.name, message: err.message } }, "pg-boss error"),
);
await boss.start();

const ctx: PipelineContext = { db, boss, env, log, providers: createProviders(env, db) };
await ensureVapidKeys(db, env.APP_ENCRYPTION_KEY);

await boss.createQueue(QUEUES.ping);
await boss.createQueue(QUEUES.failed);
await boss.createQueue(QUEUES.adminAlert);
const retry = { retryLimit: 5, retryDelay: 30, retryBackoff: true, deadLetter: QUEUES.failed };
await boss.createQueue(QUEUES.poll, { retryLimit: 0, expireInSeconds: 10 * 60 });
await boss.createQueue(QUEUES.download, { ...retry, expireInSeconds: 30 * 60 });
await boss.createQueue(QUEUES.transcribe, { ...retry, expireInSeconds: 2 * 60 * 60 });
await boss.createQueue(QUEUES.analyze, { ...retry, expireInSeconds: 30 * 60 });
// Archive failures never mark the recording as failed: no dead letter, just retries.
await boss.createQueue(QUEUES.archive, {
  retryLimit: 5,
  retryDelay: 60,
  retryBackoff: true,
  expireInSeconds: 30 * 60,
});

// Before picking up jobs: clean up what a killed/redeployed worker left mid-request.
await recoverInterrupted(ctx).catch((err) =>
  log.error({ err: { name: err.name, message: err.message } }, "recovery failed"),
);

await boss.work<{ userId?: string }>(QUEUES.poll, async ([job]) => {
  await pollSources(ctx, job?.data?.userId);
});
// Scheduled sync of connected sources (Plaud). Each account is checked; nothing is downloaded twice.
await boss.schedule(
  QUEUES.poll,
  `*/${env.PLAUD_POLL_MINUTES} * * * *`,
  {},
  { singletonKey: "poll:all" },
);
await boss.work<PipelineJob>(QUEUES.download, { localConcurrency: 2 }, async ([job]) => {
  if (job) await runStep(ctx, "download", job.data.recordingId);
});
// includeMetadata: retryCount lets hybrid mode start with the other provider on the 3rd try.
await boss.work<PipelineJob>(
  QUEUES.transcribe,
  { localConcurrency: 2, includeMetadata: true },
  async ([job]) => {
    if (job) {
      await runStep(ctx, "transcribe", job.data.recordingId, {
        retryCount: job.retryCount ?? 0,
        ...(job.data.provider ? { provider: job.data.provider } : {}),
      });
    }
  },
);
await boss.work<PipelineJob>(QUEUES.analyze, { localConcurrency: 2 }, async ([job]) => {
  if (job) await runStep(ctx, "analyze", job.data.recordingId);
});
// Removing a stretch is user-initiated and irreversible: one retry at most, no dead letter.
await boss.createQueue(QUEUES.trim, { retryLimit: 2, retryDelay: 20, expireInSeconds: 30 * 60 });
await boss.work<TrimJob>(QUEUES.trim, { localConcurrency: 1 }, async ([job]) => {
  if (job) await trimStep(ctx, job.data);
});
await boss.createQueue(QUEUES.photo, {
  retryLimit: 3,
  retryDelay: 30,
  retryBackoff: true,
  expireInSeconds: 10 * 60,
});
await boss.work<{ photoId: string }>(QUEUES.photo, { localConcurrency: 2 }, async ([job]) => {
  if (job) await describePhoto(ctx, job.data.photoId);
});
await boss.createQueue(QUEUES.unarchive, { retryLimit: 5, retryDelay: 60, retryBackoff: true });
await boss.work<{ userId: string; recordingId: string }>(QUEUES.unarchive, async ([job]) => {
  if (job) await unarchiveRecording(ctx, job.data);
});
await boss.work<PipelineJob>(QUEUES.archive, { localConcurrency: 1 }, async ([job]) => {
  if (job) await archiveRecording(ctx, job.data.recordingId);
});
await boss.createQueue(QUEUES.backup, {
  retryLimit: 1,
  retryDelay: 600,
  expireInSeconds: 2 * 60 * 60,
});
await boss.work(QUEUES.backup, async () => {
  await runBackup(ctx, () => adminUserIds(db));
});
if (env.BACKUP_CRON === "off") {
  await boss.unschedule(QUEUES.backup).catch(() => {});
  log.warn("nightly backups are disabled (BACKUP_CRON=off)");
} else {
  await boss.schedule(
    QUEUES.backup,
    env.BACKUP_CRON,
    {},
    { tz: env.DEFAULT_TIMEZONE, singletonKey: "backup" },
  );
}
await boss.createQueue(QUEUES.voiceEnroll, {
  retryLimit: 1,
  retryDelay: 60,
  expireInSeconds: 10 * 60,
});
await boss.work<{ userId: string; recordingId: string; label: string }>(
  QUEUES.voiceEnroll,
  async ([job]) => {
    if (job) await enrollVoice(ctx, job.data);
  },
);
// Real spend: ECB rate + billed Claude spend, every 4 h, once at start and on "sync now".
await boss.createQueue(QUEUES.billing, {
  retryLimit: 1,
  retryDelay: 300,
  expireInSeconds: 10 * 60,
});
await boss.work(QUEUES.billing, async () => {
  await syncBilling(ctx);
});
await boss.schedule(QUEUES.billing, "23 */4 * * *", {}, { singletonKey: "billing" });
await boss.send(QUEUES.billing, {}, { singletonKey: "billing:start" });
await boss.work<PipelineJob>(QUEUES.failed, async ([job]) => {
  if (job) await markExhausted(ctx, job.data.recordingId);
});
await boss.work<{ userIds: string[]; title: string; body: string }>(
  QUEUES.adminAlert,
  async ([job]) => {
    if (job)
      await notifyUsers(ctx, job.data.userIds, { title: job.data.title, body: job.data.body });
  },
);
await boss.work<{ at: string }>(QUEUES.ping, async ([job]) => {
  log.info({ jobId: job?.id, queue: QUEUES.ping }, "queue ok");
});
await boss.send(QUEUES.ping, { at: new Date().toISOString() });

log.info(
  {
    providers: env.AI_PROVIDERS,
    transcription: env.TRANSCRIPTION_PROVIDER,
    transcriptionKey:
      env.AI_PROVIDERS === "fixtures" ||
      !!(env.TRANSCRIPTION_PROVIDER === "elevenlabs"
        ? env.ELEVENLABS_API_KEY
        : env.MISTRAL_API_KEY),
    anthropic: env.AI_PROVIDERS === "fixtures" || !!env.ANTHROPIC_API_KEY,
  },
  "worker ready",
);
if (env.AI_PROVIDERS === "fixtures")
  log.warn("AI_PROVIDERS=fixtures: every recording gets the sample meeting");

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, "shutting down");
  // Let an in-flight transcription finish (each request is ≤ ~5 min) instead of paying it twice;
  // docker-compose.yml gives the worker a matching stop_grace_period.
  await boss.stop({ graceful: true, timeout: 5 * 60_000 });
  await close();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

import { loadWorkerEnv } from "@opennotetaker/config";
import { createLogger } from "@opennotetaker/core/logger";
import { runMigrations } from "@opennotetaker/db/migrate";
import { PgBoss } from "pg-boss";
import { QUEUES } from "./queues";

const log = createLogger("worker");
const env = loadWorkerEnv();

// Single worker instance: it owns schema migrations so `docker compose up -d` is enough.
await runMigrations(env.DATABASE_URL);
log.info("migrations applied");

const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: "pgboss" });
boss.on("error", (err) =>
  log.error({ err: { name: err.name, message: err.message } }, "pg-boss error"),
);
await boss.start();

await boss.createQueue(QUEUES.ping);
await boss.work<{ at: string }>(QUEUES.ping, async ([job]) => {
  log.info({ jobId: job?.id, queue: QUEUES.ping }, "queue ok");
});
await boss.send(QUEUES.ping, { at: new Date().toISOString() });

log.info(
  { providers: { mistral: !!env.MISTRAL_API_KEY, anthropic: !!env.ANTHROPIC_API_KEY } },
  "worker ready",
);

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  log.info({ signal }, "shutting down");
  await boss.stop({ graceful: true, timeout: 30_000 });
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

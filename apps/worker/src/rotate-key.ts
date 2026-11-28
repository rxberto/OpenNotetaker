/**
 * Rotates the master key: re-encrypts every stored provider key and instance secret.
 *   NEW_APP_ENCRYPTION_KEY=$(openssl rand -base64 32) \
 *     docker compose run --rm -e NEW_APP_ENCRYPTION_KEY worker node --import tsx src/rotate-key.ts
 * Then put the new value in APP_ENCRYPTION_KEY (or its _FILE) and restart web + worker.
 */
import { loadWorkerEnv } from "@opennotetaker/config";
import { createDb, rotateMasterKey } from "@opennotetaker/db";

const env = loadWorkerEnv();
const next = process.env.NEW_APP_ENCRYPTION_KEY;
if (!next || Buffer.from(next, "base64").length !== 32) {
  console.error(
    "Set NEW_APP_ENCRYPTION_KEY to 32 random bytes in base64 (openssl rand -base64 32)",
  );
  process.exit(1);
}
const { db, close } = createDb(env.DATABASE_URL, { max: 1 });
try {
  const n = await rotateMasterKey(db, env.APP_ENCRYPTION_KEY, next);
  console.log(
    `Re-encrypted ${n} provider keys. Now set APP_ENCRYPTION_KEY to the new value and restart.`,
  );
} finally {
  await close();
}

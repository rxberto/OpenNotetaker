/**
 * Backup command line (inside the worker container):
 *   node --import tsx src/backup/cli.ts backup
 *   node --import tsx src/backup/cli.ts decrypt <file.dump.enc> <out.dump>
 *   node --import tsx src/backup/cli.ts restore <file.dump.enc> [--target-db <name> | --target <url>] --yes
 * Restoring into DATABASE_URL replaces the current data: it needs --yes. See docs/DEPLOY.md.
 */
import { createReadStream, createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { loadWorkerEnv } from "@opennotetaker/config";
import { decryptBackupStream } from "@opennotetaker/core";
import { createLogger } from "@opennotetaker/core/logger";
import { createDb } from "@opennotetaker/db";
import type { PgBoss } from "pg-boss";
import type { PipelineContext } from "../pipeline/context";
import { createProviders } from "../providers";
import { adminUserIds } from "./admins";
import { backupKey, restoreEncrypted, runBackup } from "./run";
import { sameDatabase } from "./target";

const env = loadWorkerEnv();

const [cmd, ...args] = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const fail = (msg: string): never => {
  console.error(msg);
  process.exit(1);
};

if (cmd === "backup") {
  const { db, close } = createDb(env.DATABASE_URL, { max: 2 });
  const ctx = {
    db,
    env,
    log: createLogger("backup"),
    providers: createProviders(env, db),
    boss: null as unknown as PgBoss, // not used by backups
  } satisfies PipelineContext;
  const r = await runBackup(ctx, () => adminUserIds(db)).finally(close);
  console.log(JSON.stringify(r));
} else if (cmd === "decrypt") {
  const [input, output] = args;
  if (!input || !output) fail("usage: decrypt <file.dump.enc> <out.dump>");
  try {
    await pipeline(
      createReadStream(input as string),
      decryptBackupStream(backupKey(env)),
      createWriteStream(output as string, { mode: 0o600 }),
    );
  } catch (err) {
    await rm(output as string, { force: true });
    fail((err as Error).message);
  }
  console.log(`decrypted → ${output}`);
} else if (cmd === "restore") {
  const input = args[0];
  if (!input || input.startsWith("--"))
    fail("usage: restore <file.dump.enc> [--target-db name | --target url] --yes");
  // --target-db: another database on the same server (no password to type or leak in history).
  const targetDb = flag("--target-db");
  const sameServer = new URL(env.DATABASE_URL);
  if (targetDb) sameServer.pathname = `/${encodeURIComponent(targetDb)}`;
  const target = flag("--target") ?? (targetDb ? sameServer.toString() : env.DATABASE_URL);
  if (sameDatabase(target, env.DATABASE_URL) && !args.includes("--yes")) {
    fail("Restoring replaces the data in DATABASE_URL. Stop web/worker first and add --yes.");
  }
  await restoreEncrypted(env, input as string, target).catch((err: Error) => fail(err.message));
  console.log("restore completed");
} else {
  fail("usage: backup | decrypt <in> <out> | restore <in> [--target-db name | --target url] --yes");
}

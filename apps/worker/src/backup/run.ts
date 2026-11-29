import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import type { WorkerEnv } from "@opennotetaker/config";
import { decryptBackupStream, encryptBackupStream } from "@opennotetaker/core";
import { schema } from "@opennotetaker/db";
import { DriveStorageProvider } from "@opennotetaker/providers";
import { and, eq, inArray } from "drizzle-orm";
import { localDate, ROOT_FOLDER } from "../drive/archive";
import { DriveUnavailableError, driveFor } from "../drive/client";
import { notifyUsers } from "../notify";
import type { PipelineContext } from "../pipeline/context";
import { BACKUP_PREFIX, backupName, selectExpired } from "./rotation";

export const DRIVE_BACKUP_FOLDER = "Copias de seguridad";

/** Key used for backups: the dedicated one if set, else the master key (HKDF-derived per file). */
export const backupKey = (env: WorkerEnv) => env.BACKUP_ENCRYPTION_KEY ?? env.APP_ENCRYPTION_KEY;

/** libpq env from DATABASE_URL: the password never appears in the process arguments. */
export function pgEnv(databaseUrl: string): NodeJS.ProcessEnv {
  const u = new URL(databaseUrl);
  return {
    PATH: process.env.PATH,
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
    PGSSLMODE: u.searchParams.get("sslmode") ?? "prefer",
    PGCONNECT_TIMEOUT: "15",
  };
}

function waitExit(child: ReturnType<typeof spawn>, what: string): Promise<void> {
  let stderr = "";
  child.stderr?.on("data", (d: Buffer) => {
    stderr = (stderr + d.toString()).slice(-400);
  });
  return new Promise((resolve, reject) => {
    child.on("error", (err) => reject(new Error(`${what} could not start: ${err.message}`)));
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : // stderr of pg tools holds object names at most, never row data
          reject(new Error(`${what} exited with ${code}: ${stderr.trim().split("\n").at(-1)}`)),
    );
  });
}

/** pg_dump (custom format) → AES-256-GCM → file. Written to a temp name, renamed when complete. */
export async function dumpEncrypted(env: WorkerEnv, file: string): Promise<number> {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = path.join(path.dirname(file), `.tmp-${randomUUID()}`);
  const child = spawn(env.PG_DUMP_PATH, ["--format=custom", "--no-owner", "--no-acl"], {
    env: pgEnv(env.DATABASE_URL),
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = waitExit(child, "pg_dump");
  try {
    await Promise.all([
      pipeline(
        child.stdout,
        encryptBackupStream(backupKey(env)),
        createWriteStream(tmp, { mode: 0o600 }),
      ),
      exited,
    ]);
    await rename(tmp, file);
    await chmod(file, 0o600);
    return (await stat(file)).size;
  } catch (err) {
    child.kill("SIGTERM");
    await rm(tmp, { force: true });
    throw err;
  }
}

/** Decrypts to a temp file (only used if the auth tag verifies) and runs pg_restore. */
export async function restoreEncrypted(
  env: WorkerEnv,
  file: string,
  targetUrl: string,
  tmpDir = "/tmp/opennotetaker",
) {
  await mkdir(tmpDir, { recursive: true });
  const plain = path.join(tmpDir, `restore-${randomUUID()}.dump`);
  try {
    await pipeline(
      createReadStream(file),
      decryptBackupStream(backupKey(env)),
      createWriteStream(plain, { mode: 0o600 }),
    );
    const target = pgEnv(targetUrl);
    const child = spawn(
      env.PG_RESTORE_PATH,
      [
        // pg_restore requires --dbname; only the name goes here, the password stays in PGPASSWORD
        `--dbname=${target.PGDATABASE}`,
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-acl",
        "--single-transaction",
        plain,
      ],
      { env: target, stdio: ["ignore", "ignore", "pipe"] },
    );
    await waitExit(child, "pg_restore");
  } finally {
    await rm(plain, { force: true });
  }
}

async function rotateLocal(dir: string): Promise<number> {
  const names = (await readdir(dir)).filter((n) => n.startsWith(BACKUP_PREFIX));
  const expired = selectExpired(names);
  for (const n of expired) await rm(path.join(dir, n), { force: true });
  return expired.length;
}

/** Uploads to the Drive of the admin who enabled it; old copies go to the Drive trash. */
async function uploadToDrive(
  ctx: PipelineContext,
  admins: string[],
  file: string,
  name: string,
  bytes: number,
) {
  if (admins.length === 0) return { uploaded: false, trashed: 0 };
  const rows = await ctx.db
    .select({ userId: schema.userSettings.userId })
    .from(schema.userSettings)
    .innerJoin(
      schema.integrations,
      and(
        eq(schema.integrations.userId, schema.userSettings.userId),
        eq(schema.integrations.provider, "google"),
      ),
    )
    .where(
      and(
        eq(schema.userSettings.backupToDrive, true),
        inArray(schema.userSettings.userId, admins), // only an admin's Drive, re-checked here
      ),
    )
    .limit(1);
  const userId = rows[0]?.userId;
  if (!userId) return { uploaded: false, trashed: 0 };
  const storage = new DriveStorageProvider(await driveFor(ctx, userId));
  await storage.put(
    `${ROOT_FOLDER}/${DRIVE_BACKUP_FOLDER}/${name}`,
    createReadStream(file),
    "application/octet-stream",
    bytes,
  );
  const folder = await storage.folderFor([ROOT_FOLDER, DRIVE_BACKUP_FOLDER]);
  const children = await storage.client.listChildren(folder);
  const expired = new Set(selectExpired(children.map((c) => c.name)));
  let trashed = 0;
  for (const c of children) {
    if (expired.has(c.name)) {
      await storage.delete(c.id); // trash only: restorable from Drive for 30 days
      trashed++;
    }
  }
  return { uploaded: true, trashed };
}

/**
 * Nightly backup: encrypted dump in BACKUP_DIR (14 daily + 8 weekly), plus a copy in the admin's
 * Drive when enabled. Same-day runs overwrite that day's file. Failures are recorded and pushed
 * to admins; nothing about the database content is logged.
 */
export async function runBackup(ctx: PipelineContext, adminIds: () => Promise<string[]>) {
  const { env, log, db } = ctx;
  const startedAt = new Date();
  const name = backupName(localDate(startedAt, env.DEFAULT_TIMEZONE));
  const file = path.join(env.BACKUP_DIR, name);
  let bytes: number | null = null;
  let drive = false;
  try {
    bytes = await dumpEncrypted(env, file);
    const removed = await rotateLocal(env.BACKUP_DIR);
    let driveNote: string | null = null;
    try {
      const r = await uploadToDrive(ctx, await adminIds(), file, name, bytes);
      drive = r.uploaded;
      if (r.uploaded) log.info({ trashed: r.trashed }, "backup uploaded to drive");
    } catch (err) {
      // The local copy exists: a Drive problem is reported, not fatal.
      driveNote =
        err instanceof DriveUnavailableError ? `drive ${err.reason}` : "drive upload failed";
      log.warn({ error: (err as Error).name, reason: driveNote }, "backup drive upload failed");
    }
    await db.insert(schema.backupRuns).values({
      name,
      status: "ok",
      bytes,
      drive,
      error: driveNote,
      startedAt,
    });
    log.info({ bytes, removed, drive, ms: Date.now() - startedAt.getTime() }, "backup done");
    return { name, bytes, drive };
  } catch (err) {
    const message = (err as Error).message.slice(0, 300);
    log.error({ error: message }, "backup failed");
    await db
      .insert(schema.backupRuns)
      .values({ name, status: "failed", bytes, drive, error: message, startedAt })
      .catch(() => {});
    await notifyUsers(
      ctx,
      await adminIds(),
      "La copia de seguridad ha fallado",
      "La copia nocturna de la base de datos no se pudo hacer. Revisa los logs del worker.",
    ).catch(() => {});
    throw err;
  }
}

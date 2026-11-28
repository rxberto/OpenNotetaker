import type { WorkerEnv } from "@opennotetaker/config";
import type { Logger } from "@opennotetaker/core/logger";
import type { Db } from "@opennotetaker/db";
import type { PgBoss } from "pg-boss";
import type { Providers } from "../providers";

export interface PipelineContext {
  db: Db;
  boss: PgBoss;
  env: WorkerEnv;
  log: Logger;
  providers: Providers;
}

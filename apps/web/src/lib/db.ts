import "server-only";
import { loadBaseEnv } from "@opennotetaker/config";
import { createDb, type Db } from "@opennotetaker/db";

let db: Db | undefined;

/** Lazy singleton so `next build` never needs a database. */
export function getDb(): Db {
  db ??= createDb(loadBaseEnv().DATABASE_URL, { max: 5 }).db;
  return db;
}

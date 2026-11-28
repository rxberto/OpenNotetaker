import { loadBaseEnv } from "@opennotetaker/config";
import { runMigrations } from "./migrate";

const env = loadBaseEnv();
await runMigrations(env.DATABASE_URL);
console.log("Migrations applied");

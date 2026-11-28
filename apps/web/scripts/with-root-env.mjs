// Loads the monorepo's root .env (if present) and runs the given command with it.
// Next only reads .env files from apps/web, and forwards Node flags through NODE_OPTIONS,
// where --env-file is not allowed, so we load it here instead.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error("usage: with-root-env.mjs <command> [...args]");
  process.exit(1);
}
const child = spawn(cmd, args, { stdio: "inherit", env: process.env });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
child.on("exit", (code, signal) =>
  signal ? process.kill(process.pid, signal) : process.exit(code ?? 0),
);

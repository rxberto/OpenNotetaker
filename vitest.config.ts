import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "apps/web/src") },
  },
  test: {
    environment: "node",
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["packages/*/src/**/*.test.ts", "apps/*/src/**/*.test.{ts,tsx}"],
          exclude: ["packages/db/src/**/*.test.ts"],
        },
      },
      {
        // Postgres integration tests share one database (TEST_DATABASE_URL) and some rotate
        // the master key across whole tables: run their files one at a time.
        extends: true,
        test: {
          name: "db",
          include: ["packages/db/src/**/*.test.ts"],
          fileParallelism: false,
        },
      },
    ],
  },
});

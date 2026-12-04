import { defineConfig } from "vitest/config";

// The tests run against a throwaway PostgreSQL started by test/global-setup.ts,
// never against the real Supabase database. These values are read by src/db.ts and src/auth.ts.
export const TEST_DB_PORT = 54329;
export const TEST_AUTH_PORT = 54330;

export default defineConfig({
  test: {
    globalSetup: ["test/global-setup.ts"],
    setupFiles: ["test/setup.ts"],
    env: {
      DATABASE_URL: `postgres://postgres:postgres@localhost:${TEST_DB_PORT}/cybersec_test`,
      SUPABASE_URL: `http://localhost:${TEST_AUTH_PORT}`, // a fake "Supabase" that only serves the test signing key
      FRONTEND_URL: "http://localhost:5173",
      // The suite sends many requests from one address; the limits themselves are tested in hardening.test.ts
      RATE_LIMIT_PER_MINUTE: "100000",
      RATE_LIMIT_WRITES_PER_MINUTE: "100000",
    },
    // All files share one database and reset it before they start, so they must not run at the same time.
    fileParallelism: false,
    hookTimeout: 120_000, // the first run downloads and starts PostgreSQL
  },
});

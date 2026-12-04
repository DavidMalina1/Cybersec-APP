// Runs once before all the tests:
//  1. starts a throwaway PostgreSQL 17 (the same major version as Supabase) and loads schema.sql + seed.sql;
//  2. starts a fake "Supabase Auth" that publishes a test public key, so the API can check test tokens
//     exactly the way it checks real ones. The matching private key is handed to the tests.

import { createServer, type Server } from "node:http";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import { exportJWK, generateKeyPair, type JWK } from "jose";
import type { TestProject } from "vitest/node";
import { TEST_AUTH_PORT, TEST_DB_PORT } from "../vitest.config.js";

declare module "vitest" {
  export interface ProvidedContext {
    privateJwk: JWK;
  }
}

const dbDir = new URL("../db/", import.meta.url);

// What Supabase provides and plain PostgreSQL does not: the auth.users table and the API roles.
const SUPABASE_STUB = `
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT,
                           created_at TIMESTAMPTZ DEFAULT now(), last_sign_in_at TIMESTAMPTZ);
`;

export default async function setup(project: TestProject) {
  // ---- 1. Database ----
  const postgres = new EmbeddedPostgres({
    databaseDir: mkdtempSync(join(tmpdir(), "cybersec-test-pg-")),
    port: TEST_DB_PORT,
    user: "postgres",
    password: "postgres",
    persistent: false, // the data folder is deleted on stop()
    onLog: () => {},
  });
  await postgres.initialise();
  await postgres.start();
  await postgres.createDatabase("cybersec_test");

  const client = new pg.Client({
    connectionString: `postgres://postgres:postgres@localhost:${TEST_DB_PORT}/cybersec_test`,
  });
  await client.connect();
  await client.query(SUPABASE_STUB);
  await client.query(readFileSync(new URL("schema.sql", dbDir), "utf8"));
  await client.end();

  // ---- 2. Fake Supabase Auth: serves only the public key (JWKS) ----
  const { publicKey, privateKey } = await generateKeyPair("ES256", { extractable: true });
  const kid = "test-key";
  const jwks = { keys: [{ ...(await exportJWK(publicKey)), kid, alg: "ES256", use: "sig" }] };

  const server: Server = createServer((req, res) => {
    if (req.url === "/auth/v1/.well-known/jwks.json") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(jwks));
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(TEST_AUTH_PORT, resolve));

  project.provide("privateJwk", { ...(await exportJWK(privateKey)), kid, alg: "ES256" });

  // Teardown, after all the tests
  return async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await postgres.stop();
  };
}

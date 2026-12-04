// Shared tools for the tests: test users, login tokens, a request helper and a database reset.

import { readFileSync } from "node:fs";
import { inject } from "vitest";
import request from "supertest";
import { generateKeyPair, importJWK, SignJWT, type CryptoKey } from "jose";
import { app } from "../src/app.js";
import { pool } from "../src/db.js";

/** The test logins. analyst1 = Andrei Popescu (analysts.id 1), analyst2 = Maria Ionescu (id 2) in seed.sql. */
export const USERS = {
  admin: { id: "00000000-0000-4000-8000-000000000001", email: "admin@test.local" },
  analyst1: { id: "00000000-0000-4000-8000-000000000002", email: "andrei@test.local" },
  analyst2: { id: "00000000-0000-4000-8000-000000000003", email: "maria@test.local" },
  norole: { id: "00000000-0000-4000-8000-000000000004", email: "nobody@test.local" },
} as const;
export type Who = keyof typeof USERS;

const seedSql = readFileSync(new URL("../db/seed.sql", import.meta.url), "utf8");

/**
 * Puts the database back to the seed data and gives the test logins their roles.
 * Every test file calls it first, so files do not depend on each other.
 */
export async function resetDb() {
  // Safety net: this empties tables, so it must only ever run on the throwaway test database.
  if (!/@localhost:54329\/cybersec_test$/.test(process.env.DATABASE_URL ?? "")) {
    throw new Error(`Refusing to reset a database that is not the local test database: ${process.env.DATABASE_URL?.replace(/:[^:@/]+@/, ":***@")}`);
  }
  await pool.query(seedSql); // TRUNCATE ... RESTART IDENTITY, then the sample rows
  for (const u of Object.values(USERS)) {
    await pool.query("INSERT INTO auth.users (id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING", [u.id, u.email]);
  }
  await pool.query("SELECT set_user_role($1, 'admin')", [USERS.admin.email]);
  await pool.query("SELECT set_user_role($1, 'analyst', 1)", [USERS.analyst1.email]);
  await pool.query("SELECT set_user_role($1, 'analyst', 2)", [USERS.analyst2.email]);
}

let signingKey: CryptoKey | Uint8Array | undefined;

/** A token as Supabase would issue it. The options build broken tokens for the negative tests. */
export async function token(
  who: Who,
  opts: { expired?: boolean; audience?: string; issuer?: string; foreignKey?: boolean } = {},
) {
  signingKey ??= await importJWK(inject("privateJwk"), "ES256");
  const key = opts.foreignKey ? (await generateKeyPair("ES256")).privateKey : signingKey;
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: USERS[who].email, role: "authenticated" })
    .setProtectedHeader({ alg: "ES256", kid: "test-key" })
    .setSubject(USERS[who].id)
    .setIssuer(opts.issuer ?? `${process.env.SUPABASE_URL}/auth/v1`)
    .setAudience(opts.audience ?? "authenticated")
    .setIssuedAt(now - 120)
    .setExpirationTime(opts.expired ? now - 60 : now + 3600)
    .sign(key);
}

/** A request to the API as one of the test users: as("analyst1").get("/api/clients") */
export function as(who: Who) {
  // The token is created first and the body attached before the request is returned:
  // a supertest request is sent as soon as it is awaited.
  const send = async (method: "get" | "post" | "put" | "patch" | "delete", url: string, body?: object) => {
    const req = request(app)[method](url).set("Authorization", `Bearer ${await token(who)}`);
    return body === undefined ? req : req.send(body);
  };
  return {
    get: (url: string) => send("get", url),
    post: (url: string, body?: object) => send("post", url, body),
    put: (url: string, body?: object) => send("put", url, body),
    patch: (url: string, body?: object) => send("patch", url, body),
    delete: (url: string) => send("delete", url),
  };
}

/** A request with no login at all. */
export const anonymous = () => request(app);

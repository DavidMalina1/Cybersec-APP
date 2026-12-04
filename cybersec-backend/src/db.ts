import pg from "pg";
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const { Pool, types } = pg;

// Postgres sends NUMERIC and BIGINT (the result of COUNT) as text.
// Convert them to JavaScript numbers so the JSON contains 27.9, not "27.9".
types.setTypeParser(1700, (v) => parseFloat(v)); // NUMERIC
types.setTypeParser(20, (v) => parseInt(v, 10)); // BIGINT
// Dates stay as text ("2026-11-05 13:00:00") so the server's time zone cannot shift them.
types.setTypeParser(1114, (v) => v); // TIMESTAMP
types.setTypeParser(1082, (v) => v); // DATE

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is missing. Copy .env.example to .env and fill it in.");
}

const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);

// SSL parameters in the URL would replace the settings below (pg reads the URL last), so we refuse them.
if (/[?&](sslmode|sslrootcert|ssl)=/i.test(connectionString)) {
  throw new Error("Remove sslmode/sslrootcert/ssl from DATABASE_URL: SSL is configured in db.ts.");
}

/**
 * Supabase requires an encrypted (SSL) connection, and we also check WHO we are talking to:
 * the server's certificate must be signed by Supabase's root CA and match the host name.
 * Without that check, anyone between us and Supabase could pose as the database and read the password.
 * The CA file comes from Supabase -> Project Settings -> Database -> SSL Configuration -> Download certificate.
 */
function sslConfig() {
  if (isLocal) return false; // a local database has no SSL
  const caPath =
    process.env.DATABASE_CA_CERT ?? fileURLToPath(new URL("../certs/supabase-ca.crt", import.meta.url));
  let ca: string;
  try {
    ca = readFileSync(caPath, "utf8");
  } catch {
    throw new Error(
      `Supabase CA certificate not found at ${caPath}. Download it from Supabase -> Project Settings -> ` +
        "Database -> SSL Configuration, or set DATABASE_CA_CERT to its path.",
    );
  }
  return { ca, rejectUnauthorized: true };
}

export const pool = new Pool({
  connectionString,
  ssl: sslConfig(),
  max: 10,
});

/** Runs a parameterized query and returns the rows. */
export async function query<T extends pg.QueryResultRow = any>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await pool.query<T>(text, params);
  return result.rows;
}

import pg from "pg";
import "dotenv/config";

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

export const pool = new Pool({
  connectionString,
  // Supabase requires an encrypted (SSL) connection; a local database does not.
  ssl: isLocal ? false : { rejectUnauthorized: false },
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

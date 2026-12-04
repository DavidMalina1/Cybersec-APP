// Runs in every test file: close the database connections when the file is done.
import { afterAll } from "vitest";
import { pool } from "../src/db.js";

afterAll(async () => {
  await pool.end();
});

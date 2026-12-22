import type { Response } from "express";
import { z } from "zod";
import { query } from "./db.js";
import { HttpError, notFound } from "./errors.js";

// Shared helpers for INSERT / UPDATE / DELETE.
// Column names come from the keys of objects validated by Zod (so only allowed columns),
// and values are always sent as parameters ($1, $2...), never pasted into the SQL text.

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** The fields that were sent (Zod may leave the missing optional ones in the object as undefined). */
const sentFields = (data: Record<string, unknown>) => Object.entries(data).filter(([, value]) => value !== undefined);

export async function insertRow(table: string, data: Record<string, unknown>) {
  const fields = sentFields(data);
  const cols = fields.map(([col]) => col);
  const sql = `INSERT INTO ${quote(table)} (${cols.map(quote).join(", ")})
               VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")})
               RETURNING *`;
  const [row] = await query(sql, fields.map(([, value]) => value));
  return row;
}

export async function updateRow(
  table: string,
  where: Record<string, unknown>,
  data: Record<string, unknown>,
  label: string,
) {
  const fields = sentFields(data);
  const cols = fields.map(([col]) => col);
  if (cols.length === 0) throw new HttpError(400, "No fields to update were sent");
  const whereCols = Object.keys(where);
  const sql = `UPDATE ${quote(table)}
               SET ${cols.map((c, i) => `${quote(c)} = $${i + 1}`).join(", ")}
               WHERE ${whereCols.map((c, i) => `${quote(c)} = $${cols.length + i + 1}`).join(" AND ")}
               RETURNING *`;
  const [row] = await query(sql, [...fields.map(([, value]) => value), ...Object.values(where)]);
  if (!row) throw notFound(label);
  return row;
}

export async function deleteRow(table: string, where: Record<string, unknown>, label: string) {
  const whereCols = Object.keys(where);
  const sql = `DELETE FROM ${quote(table)}
               WHERE ${whereCols.map((c, i) => `${quote(c)} = $${i + 1}`).join(" AND ")}
               RETURNING *`;
  const [row] = await query(sql, Object.values(where));
  if (!row) throw notFound(label);
  return row;
}

export async function getById(table: string, id: number, label: string) {
  const [row] = await query(`SELECT * FROM ${quote(table)} WHERE id = $1`, [id]);
  if (!row) throw notFound(label);
  return row;
}

// Pagination for the lists: ?limit= (1-1000, default 500) and ?offset= (default 0).
// The total number of rows goes in the X-Total-Count header, so a client can build page links.
const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).default(500),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Runs an ordered list query one page at a time and sends it, with X-Total-Count. */
export async function sendPage(res: Response, reqQuery: unknown, sql: string, params: unknown[] = []) {
  const { limit, offset } = pageSchema.parse(reqQuery);
  const n = params.length;
  const [rows, [{ total }]] = await Promise.all([
    query(`${sql} LIMIT $${n + 1} OFFSET $${n + 2}`, [...params, limit, offset]),
    query<{ total: number }>(`SELECT count(*) AS total FROM (${sql}) AS t`, params),
  ]);
  res.set("X-Total-Count", String(total)).json(rows);
}

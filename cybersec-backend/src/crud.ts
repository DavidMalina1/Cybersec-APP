import { query } from "./db.js";
import { HttpError, notFound } from "./errors.js";

// Shared helpers for INSERT / UPDATE / DELETE.
// Column names come from the keys of objects validated by Zod (so only allowed columns),
// and values are always sent as parameters ($1, $2...), never pasted into the SQL text.

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

export async function insertRow(table: string, data: Record<string, unknown>) {
  const cols = Object.keys(data);
  const sql = `INSERT INTO ${quote(table)} (${cols.map(quote).join(", ")})
               VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")})
               RETURNING *`;
  const [row] = await query(sql, Object.values(data));
  return row;
}

export async function updateRow(
  table: string,
  where: Record<string, unknown>,
  data: Record<string, unknown>,
  label: string,
) {
  const cols = Object.keys(data);
  if (cols.length === 0) throw new HttpError(400, "No fields to update were sent");
  const whereCols = Object.keys(where);
  const sql = `UPDATE ${quote(table)}
               SET ${cols.map((c, i) => `${quote(c)} = $${i + 1}`).join(", ")}
               WHERE ${whereCols.map((c, i) => `${quote(c)} = $${cols.length + i + 1}`).join(" AND ")}
               RETURNING *`;
  const [row] = await query(sql, [...Object.values(data), ...Object.values(where)]);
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

/** Removes undefined fields (Zod leaves them like that when they were not sent). */
export const defined = <T extends Record<string, unknown>>(obj: T) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

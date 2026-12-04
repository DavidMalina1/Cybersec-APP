import { Router, type Request } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { adminOnly } from "../auth.js";
import { HttpError } from "../errors.js";

// Admins only: the Supabase logins and their roles (admin / analyst / none).
// Logins themselves are created in Supabase (Authentication -> Users); here they get or lose access.
// A role change takes effect on the user's very next request: the role is read on every request.
export const users = Router();
users.use(adminOnly);

const SELECT_USER = `
  SELECT u.id, u.email, u.created_at, u.last_sign_in_at, r.role, r.analyst_id,
         an.first_name || ' ' || an.last_name AS analyst
    FROM auth.users u
    LEFT JOIN user_roles r ON r.user_id = u.id
    LEFT JOIN analysts an  ON an.id = r.analyst_id`;

const userIdParam = (value: unknown) => {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new HttpError(400, `Invalid user ID: "${value}"`);
  return parsed.data;
};

// An admin could otherwise lock everyone (themselves included) out of user management.
const assertNotSelf = (req: Request, id: string) => {
  if (id === req.user?.id) throw new HttpError(400, "You cannot change or remove your own role");
};

export const roleSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("admin") }),
  z.object({ role: z.literal("analyst"), analyst_id: z.number().int().positive() }),
]);

users.get("/", async (_req, res) => {
  res.json(await query(`${SELECT_USER} ORDER BY lower(u.email)`));
});

// The access log: who gave or removed which role, newest first
users.get("/events", async (req, res) => {
  const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(req.query);
  res.json(
    await query(
      `SELECT e.id, e.changed_at, e.changed_by_email, e.user_id, e.user_email, e.action,
              e.old_role, e.new_role, e.old_analyst_id, e.new_analyst_id
         FROM user_role_events e
        ORDER BY e.changed_at DESC, e.id DESC
        LIMIT $1`,
      [limit],
    ),
  );
});

// PUT /api/users/:id/role  {"role":"admin"} or {"role":"analyst","analyst_id":2}
users.put("/:id/role", async (req, res) => {
  const id = userIdParam(req.params.id);
  const body = roleSchema.parse(req.body);
  assertNotSelf(req, id);

  const [exists] = await query("SELECT 1 FROM auth.users WHERE id = $1", [id]);
  if (!exists) throw new HttpError(404, "User not found");

  try {
    await query(
      `INSERT INTO user_roles (user_id, role, analyst_id) VALUES ($1, $2, $3)
       ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, analyst_id = EXCLUDED.analyst_id`,
      [id, body.role, body.role === "analyst" ? body.analyst_id : null],
    );
  } catch (err) {
    const e = err as { code?: string; constraint?: string };
    if (e.code === "23505" && e.constraint === "user_roles_analyst_id_key") {
      throw new HttpError(409, "This analyst is already linked to another login");
    }
    if (e.code === "23503" && e.constraint === "user_roles_analyst_id_fkey") {
      throw new HttpError(400, "Analyst not found");
    }
    throw err;
  }
  const [user] = await query(`${SELECT_USER} WHERE u.id = $1`, [id]);
  res.json(user);
});

// Removes the role: the login still exists but gets 403 everywhere
users.delete("/:id/role", async (req, res) => {
  const id = userIdParam(req.params.id);
  assertNotSelf(req, id);
  const rows = await query("DELETE FROM user_roles WHERE user_id = $1 RETURNING user_id", [id]);
  if (!rows.length) throw new HttpError(404, "This user has no role");
  res.status(204).end();
});

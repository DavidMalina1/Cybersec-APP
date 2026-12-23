import { Router, type Request } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { sendPage } from "../crud.js";
import { adminOnly } from "../auth.js";
import { HttpError, notFound } from "../errors.js";
import { dbId } from "../schemas.js";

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
  // Lower case, as the database writes it: otherwise an admin could pass assertNotSelf with their ID in capitals
  const parsed = z.uuid().toLowerCase().safeParse(value);
  if (!parsed.success) throw new HttpError(400, `Invalid user ID: "${value}"`);
  return parsed.data;
};

// An admin could otherwise lock everyone (themselves included) out of user management.
const assertNotSelf = (req: Request, id: string) => {
  if (id === req.user?.id) throw new HttpError(400, "You cannot change or remove your own role");
};

const roleSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("admin") }),
  z.object({ role: z.literal("analyst"), analyst_id: dbId }),
]);

users.get("/", async (_req, res) => {
  res.json(await query(`${SELECT_USER} ORDER BY lower(u.email)`));
});

// The access log: who gave or removed which role, newest first
users.get("/events", async (req, res) => {
  await sendPage(
    res,
    req.query,
    `SELECT id, changed_at, changed_by_email, user_id, user_email, action,
            old_role, new_role, old_analyst_id, new_analyst_id
       FROM user_role_events
      ORDER BY changed_at DESC, id DESC`,
  );
});

// PUT /api/users/:id/role  {"role":"admin"} or {"role":"analyst","analyst_id":2}
users.put("/:id/role", async (req, res) => {
  const id = userIdParam(req.params.id);
  const body = roleSchema.parse(req.body);
  assertNotSelf(req, id);

  const [exists] = await query("SELECT 1 FROM auth.users WHERE id = $1", [id]);
  if (!exists) throw notFound("User");

  await query(
    `INSERT INTO user_roles (user_id, role, analyst_id) VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, analyst_id = EXCLUDED.analyst_id`,
    [id, body.role, body.role === "analyst" ? body.analyst_id : null],
  );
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

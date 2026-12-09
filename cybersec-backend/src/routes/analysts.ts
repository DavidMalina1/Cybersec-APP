import { Router, type Request } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined } from "../crud.js";
import { HttpError, idParam, notFound } from "../errors.js";
import { adminOnly } from "../auth.js";
import { analystSchema } from "../schemas.js";
import { assertEmailDomainExists } from "../email.js";
import { DEADLINE } from "./reports.js";

export const analysts = Router();

// Colleagues' personal data is confidential: an analyst sees the team's names and specializations,
// but only their own email address. Admins see everything.
const SELECT_ANALYST = `
  SELECT id, last_name, first_name, specialization,
         CASE WHEN $1::int IS NULL OR id = $1 THEN email END AS email
    FROM analysts`;
const selfOrAll = (req: Request) => (req.user?.role === "admin" ? null : (req.user?.analyst_id ?? -1));

analysts.get("/", async (req, res) => {
  res.json(await query(`${SELECT_ANALYST} ORDER BY last_name, first_name`, [selfOrAll(req)]));
});

analysts.get("/:id", async (req, res) => {
  const [row] = await query(`${SELECT_ANALYST} WHERE id = $2`, [selfOrAll(req), idParam(req.params.id)]);
  if (!row) throw notFound("Analyst");
  res.json(row);
});

// F5: the open or in-progress incidents assigned to the analyst (an analyst may only ask for their own)
analysts.get("/:id/incidents", async (req, res) => {
  const id = idParam(req.params.id);
  if (req.user?.role !== "admin" && id !== req.user?.analyst_id) {
    throw new HttpError(403, "You can only see the incidents assigned to you");
  }
  await getById("analysts", id, "Analyst");
  res.json(await query(`SELECT i.*, ${DEADLINE} FROM analyst_incidents($1) i ORDER BY due_at`, [id]));
});

analysts.post("/", adminOnly, async (req, res) => {
  const data = defined(analystSchema.parse(req.body));
  await assertEmailDomainExists(data.email as string);
  res.status(201).json(await insertRow("analysts", data));
});

analysts.patch("/:id", adminOnly, async (req, res) => {
  const data = defined(analystSchema.partial().parse(req.body));
  if (data.email) await assertEmailDomainExists(data.email as string);
  res.json(await updateRow("analysts", { id: idParam(req.params.id) }, data, "Analyst"));
});

analysts.delete("/:id", adminOnly, async (req, res) => {
  await deleteRow("analysts", { id: idParam(req.params.id) }, "Analyst");
  res.status(204).end();
});

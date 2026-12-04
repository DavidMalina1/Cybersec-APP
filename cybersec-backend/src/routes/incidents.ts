import { Router, type Request } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, defined, sendPage } from "../crud.js";
import { HttpError, idParam, notFound } from "../errors.js";
import { adminOnly } from "../auth.js";
import { incidentSchema, statusSchema, INCIDENT_STATUSES } from "../schemas.js";
import { DEADLINE } from "./reports.js";

export const incidents = Router();

const SELECT_INCIDENT = `
  SELECT i.*, a.name AS asset, a.ip_address, c.id AS client_id, c.name AS client,
         an.first_name || ' ' || an.last_name AS analyst,
         -- the deadline set by the severity (db/migrations/007_incident_deadlines.sql)
         ${DEADLINE}
    FROM incidents i
    JOIN assets a        ON a.id = i.asset_id
    JOIN clients c       ON c.id = a.client_id
    LEFT JOIN analysts an ON an.id = i.analyst_id`;

/**
 * Admins may change any incident; an analyst only the ones assigned to them.
 * (A missing incident is left to the UPDATE, which answers 404.)
 */
async function assertCanEdit(req: Request, id: number) {
  if (req.user?.role === "admin") return;
  const [row] = await query<{ analyst_id: number | null }>("SELECT analyst_id FROM incidents WHERE id = $1", [id]);
  if (row && row.analyst_id !== req.user?.analyst_id) {
    throw new HttpError(403, "You can only change incidents assigned to you");
  }
}

// GET /api/incidents?status=open&analyst_id=1&client_id=3
incidents.get("/", async (req, res) => {
  const filters = z
    .object({
      status: z.enum(INCIDENT_STATUSES).optional(),
      analyst_id: z.coerce.number().int().positive().optional(),
      client_id: z.coerce.number().int().positive().optional(),
    })
    .parse(req.query);
  await sendPage(
    res,
    req.query,
    `${SELECT_INCIDENT}
      WHERE ($1::text IS NULL OR i.status = $1)
        AND ($2::int  IS NULL OR i.analyst_id = $2)
        AND ($3::int  IS NULL OR c.id = $3)
      ORDER BY i.occurred_at DESC, i.id DESC`,
    [filters.status ?? null, filters.analyst_id ?? null, filters.client_id ?? null],
  );
});

incidents.get("/:id", async (req, res) => {
  const [row] = await query(`${SELECT_INCIDENT} WHERE i.id = $1`, [idParam(req.params.id)]);
  if (!row) throw notFound("Incident");
  res.json(row);
});

// Audit log: everything that happened to the incident, oldest first (kept even after it is deleted)
incidents.get("/:id/history", async (req, res) => {
  res.json(
    await query(
      `SELECT id, changed_at, changed_by_email, action, old_status, new_status, changes
         FROM incident_events
        WHERE incident_id = $1
        ORDER BY changed_at, id`,
      [idParam(req.params.id)],
    ),
  );
});

// F2: report an incident
incidents.post("/", async (req, res) => {
  res.status(201).json(await insertRow("incidents", defined(incidentSchema.parse(req.body))));
});

incidents.patch("/:id", async (req, res) => {
  const id = idParam(req.params.id);
  const data = defined(incidentSchema.partial().parse(req.body));
  await assertCanEdit(req, id);
  // Only an admin may hand an incident over to someone else
  if (req.user?.role !== "admin" && "analyst_id" in data && data.analyst_id !== req.user?.analyst_id) {
    throw new HttpError(403, "Only an administrator can reassign an incident");
  }
  res.json(await updateRow("incidents", { id }, data, "Incident"));
});

// F6: change the status through the set_incident_status function
incidents.patch("/:id/status", async (req, res) => {
  const id = idParam(req.params.id);
  const { status } = statusSchema.parse(req.body);
  await assertCanEdit(req, id);
  await query("SELECT set_incident_status($1, $2)", [id, status]);
  res.json({ id, status });
});

incidents.delete("/:id", adminOnly, async (req, res) => {
  await deleteRow("incidents", { id: idParam(req.params.id) }, "Incident");
  res.status(204).end();
});

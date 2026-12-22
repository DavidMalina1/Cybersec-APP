import { Router, type Request } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, sendPage } from "../crud.js";
import { HttpError, idParam, notFound } from "../errors.js";
import { adminOnly, analystScope, INCIDENT_SCOPE, isAdmin } from "../auth.js";
import { incidentSchema, statusSchema, INCIDENT_STATUSES, queryId } from "../schemas.js";
import { SELECT_INCIDENT } from "../incidentSql.js";

export const incidents = Router();

/**
 * Need-to-know: an analyst sees only the incidents assigned to them and the unassigned ones.
 * Someone else's incident is answered with 404, as if it did not exist, so its existence is not revealed.
 */
async function assertCanSee(req: Request, id: number) {
  const scope = analystScope(req);
  if (scope === null) return;
  const [row] = await query<{ analyst_id: number | null }>("SELECT analyst_id FROM incidents WHERE id = $1", [id]);
  if (!row || (row.analyst_id !== null && row.analyst_id !== scope)) throw notFound("Incident");
}

/**
 * Admins may change any incident; an analyst only the ones assigned to them
 * (an unassigned one is visible to them, but only an admin assigns it).
 * (A missing incident is left to the UPDATE, which answers 404.)
 */
async function assertCanEdit(req: Request, id: number) {
  if (isAdmin(req)) return;
  await assertCanSee(req, id);
  const [row] = await query<{ analyst_id: number | null }>("SELECT analyst_id FROM incidents WHERE id = $1", [id]);
  // (an analyst_id of null on either side never counts as a match)
  if (row && (row.analyst_id === null || row.analyst_id !== req.user?.analyst_id)) {
    throw new HttpError(403, "You can only change incidents assigned to you");
  }
}

/** An analyst may assign an incident only to themselves, or leave it unassigned. */
function assertCanAssign(req: Request, analystId: number | null | undefined) {
  if (isAdmin(req) || analystId === undefined || analystId === null) return;
  if (analystId !== req.user?.analyst_id) {
    throw new HttpError(403, "Only an administrator can assign an incident to another analyst");
  }
}

// GET /api/incidents?status=open&analyst_id=1&client_id=3 (analyst_id=none: the unassigned ones)
incidents.get("/", async (req, res) => {
  const filters = z
    .object({
      status: z.enum(INCIDENT_STATUSES).optional(),
      // a number, or "none" for the unassigned incidents
      analyst_id: z.union([z.literal("none"), queryId]).optional(),
      client_id: queryId.optional(),
    })
    .parse(req.query);
  await sendPage(
    res,
    req.query,
    `${SELECT_INCIDENT}
      WHERE ($1::text IS NULL OR i.status = $1)
        AND ($2::int  IS NULL OR i.analyst_id = $2)
        AND (NOT $5::boolean OR i.analyst_id IS NULL)
        AND ($3::int  IS NULL OR c.id = $3)
        AND ${INCIDENT_SCOPE(4)}
      ORDER BY i.occurred_at DESC, i.id DESC`,
    [
      filters.status ?? null,
      typeof filters.analyst_id === "number" ? filters.analyst_id : null,
      filters.client_id ?? null,
      analystScope(req),
      filters.analyst_id === "none",
    ],
  );
});

incidents.get("/:id", async (req, res) => {
  const [row] = await query(`${SELECT_INCIDENT} WHERE i.id = $1 AND ${INCIDENT_SCOPE(2)}`, [
    idParam(req.params.id),
    analystScope(req),
  ]);
  if (!row) throw notFound("Incident");
  res.json(row);
});

// Audit log: everything that happened to the incident, oldest first (kept even after it is deleted).
// Analysts: only for incidents they may see (a deleted incident's log is for admins), and colleagues'
// email addresses are replaced by "a colleague".
incidents.get("/:id/history", async (req, res) => {
  const id = idParam(req.params.id);
  await assertCanSee(req, id);
  res.json(
    await query(
      `SELECT id, changed_at,
              -- (by email, not changed_by: that one is emptied when a login is deleted)
              CASE WHEN $2::boolean OR changed_by_email IS NULL OR changed_by = $3::uuid THEN changed_by_email
                   ELSE 'a colleague' END AS changed_by_email,
              action, old_status, new_status, changes
         FROM incident_events
        WHERE incident_id = $1
        ORDER BY changed_at, id`,
      [id, isAdmin(req), req.user?.id ?? null],
    ),
  );
});

// F2: report an incident
incidents.post("/", async (req, res) => {
  const data = incidentSchema.parse(req.body);
  assertCanAssign(req, data.analyst_id);
  res.status(201).json(await insertRow("incidents", data));
});

incidents.patch("/:id", async (req, res) => {
  const id = idParam(req.params.id);
  const data = incidentSchema.partial().parse(req.body);
  await assertCanEdit(req, id);
  // Only an admin may hand an incident over to someone else (or unassign it)
  if (!isAdmin(req) && data.analyst_id !== undefined && data.analyst_id !== req.user?.analyst_id) {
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

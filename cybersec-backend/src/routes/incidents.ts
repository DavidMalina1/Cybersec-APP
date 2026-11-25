import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, defined } from "../crud.js";
import { idParam, notFound } from "../errors.js";
import { incidentSchema, statusSchema, INCIDENT_STATUSES } from "../schemas.js";

export const incidents = Router();

const SELECT_INCIDENT = `
  SELECT i.*, a.name AS asset, a.ip_address, c.id AS client_id, c.name AS client,
         an.first_name || ' ' || an.last_name AS analyst
    FROM incidents i
    JOIN assets a        ON a.id = i.asset_id
    JOIN clients c       ON c.id = a.client_id
    LEFT JOIN analysts an ON an.id = i.analyst_id`;

// GET /api/incidents?status=open&analyst_id=1&client_id=3
incidents.get("/", async (req, res) => {
  const filters = z
    .object({
      status: z.enum(INCIDENT_STATUSES).optional(),
      analyst_id: z.coerce.number().int().positive().optional(),
      client_id: z.coerce.number().int().positive().optional(),
    })
    .parse(req.query);
  res.json(
    await query(
      `${SELECT_INCIDENT}
        WHERE ($1::text IS NULL OR i.status = $1)
          AND ($2::int  IS NULL OR i.analyst_id = $2)
          AND ($3::int  IS NULL OR c.id = $3)
        ORDER BY i.occurred_at DESC`,
      [filters.status ?? null, filters.analyst_id ?? null, filters.client_id ?? null],
    ),
  );
});

incidents.get("/:id", async (req, res) => {
  const [row] = await query(`${SELECT_INCIDENT} WHERE i.id = $1`, [idParam(req.params.id)]);
  if (!row) throw notFound("Incident");
  res.json(row);
});

// F2: report an incident
incidents.post("/", async (req, res) => {
  res.status(201).json(await insertRow("incidents", defined(incidentSchema.parse(req.body))));
});

incidents.patch("/:id", async (req, res) => {
  const data = defined(incidentSchema.partial().parse(req.body));
  res.json(await updateRow("incidents", { id: idParam(req.params.id) }, data, "Incident"));
});

// F6: change the status through the set_incident_status function
incidents.patch("/:id/status", async (req, res) => {
  const id = idParam(req.params.id);
  const { status } = statusSchema.parse(req.body);
  await query("SELECT set_incident_status($1, $2)", [id, status]);
  res.json({ id, status });
});

incidents.delete("/:id", async (req, res) => {
  await deleteRow("incidents", { id: idParam(req.params.id) }, "Incident");
  res.status(204).end();
});

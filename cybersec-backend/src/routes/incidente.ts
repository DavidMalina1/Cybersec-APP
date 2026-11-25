import { Router } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, defined } from "../crud.js";
import { idParam, notFound } from "../errors.js";
import { incidentSchema, statusSchema, STATUS_INCIDENT } from "../schemas.js";
import { z } from "zod";

export const incidente = Router();

const SELECT_INCIDENT = `
  SELECT i.*, a.denumire AS activ, a.adresa_ip, c.id AS id_client, c.denumire AS client,
         an.nume || ' ' || an.prenume AS analist
    FROM incident i
    JOIN activ a        ON a.id = i.id_activ
    JOIN client c       ON c.id = a.id_client
    LEFT JOIN analist an ON an.id = i.id_analist`;

// GET /api/incidente?status=deschis&id_analist=1&id_client=3
incidente.get("/", async (req, res) => {
  const filters = z
    .object({
      status: z.enum(STATUS_INCIDENT).optional(),
      id_analist: z.coerce.number().int().positive().optional(),
      id_client: z.coerce.number().int().positive().optional(),
    })
    .parse(req.query);
  res.json(
    await query(
      `${SELECT_INCIDENT}
        WHERE ($1::text IS NULL OR i.status = $1)
          AND ($2::int  IS NULL OR i.id_analist = $2)
          AND ($3::int  IS NULL OR c.id = $3)
        ORDER BY i.data_ora DESC`,
      [filters.status ?? null, filters.id_analist ?? null, filters.id_client ?? null],
    ),
  );
});

incidente.get("/:id", async (req, res) => {
  const [row] = await query(`${SELECT_INCIDENT} WHERE i.id = $1`, [idParam(req.params.id)]);
  if (!row) throw notFound("Incidentul");
  res.json(row);
});

// F2: înregistrare incident
incidente.post("/", async (req, res) => {
  res.status(201).json(await insertRow("incident", defined(incidentSchema.parse(req.body))));
});

incidente.patch("/:id", async (req, res) => {
  const data = defined(incidentSchema.partial().parse(req.body));
  res.json(await updateRow("incident", { id: idParam(req.params.id) }, data, "Incidentul"));
});

// F6: schimbarea statusului prin funcția schimba_status_incident
incidente.patch("/:id/status", async (req, res) => {
  const id = idParam(req.params.id);
  const { status } = statusSchema.parse(req.body);
  await query("SELECT schimba_status_incident($1, $2)", [id, status]);
  res.json({ id, status });
});

incidente.delete("/:id", async (req, res) => {
  await deleteRow("incident", { id: idParam(req.params.id) }, "Incidentul");
  res.status(204).end();
});

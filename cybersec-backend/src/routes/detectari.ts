import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { insertRow, deleteRow, defined } from "../crud.js";
import { idParam } from "../errors.js";
import { detectareSchema, STATUS_VULN } from "../schemas.js";

// Vulnerabilitățile găsite la scanarea activelor (tabelul de legătură M:N).
export const detectari = Router();

// GET /api/detectari?id_activ=7&status=neremediată
detectari.get("/", async (req, res) => {
  const f = z
    .object({
      id_activ: z.coerce.number().int().positive().optional(),
      status: z.enum(STATUS_VULN).optional(),
    })
    .parse(req.query);
  res.json(
    await query(
      `SELECT vd.*, a.denumire AS activ, c.denumire AS client, v.cod_cve, v.scor_cvss
         FROM vulnerabilitate_detectata vd
         JOIN activ a           ON a.id = vd.id_activ
         JOIN client c          ON c.id = a.id_client
         JOIN vulnerabilitate v ON v.id = vd.id_vulnerabilitate
        WHERE ($1::int  IS NULL OR vd.id_activ = $1)
          AND ($2::text IS NULL OR vd.status = $2)
        ORDER BY v.scor_cvss DESC`,
      [f.id_activ ?? null, f.status ?? null],
    ),
  );
});

// F3: înregistrarea unei vulnerabilități găsite la scanare
detectari.post("/", async (req, res) => {
  res.status(201).json(await insertRow("vulnerabilitate_detectata", defined(detectareSchema.parse(req.body))));
});

// F6: marcare ca remediată prin funcția marcheaza_remediata
detectari.patch("/:idActiv/:idVuln/remediere", async (req, res) => {
  const idActiv = idParam(req.params.idActiv);
  const idVuln = idParam(req.params.idVuln);
  await query("SELECT marcheaza_remediata($1, $2)", [idActiv, idVuln]);
  res.json({ id_activ: idActiv, id_vulnerabilitate: idVuln, status: "remediată" });
});

detectari.delete("/:idActiv/:idVuln", async (req, res) => {
  await deleteRow(
    "vulnerabilitate_detectata",
    { id_activ: idParam(req.params.idActiv), id_vulnerabilitate: idParam(req.params.idVuln) },
    "Detectarea",
  );
  res.status(204).end();
});

import { Router } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined } from "../crud.js";
import { idParam } from "../errors.js";
import { activSchema } from "../schemas.js";

export const active = Router();

// GET /api/active?ip=192.168.1   — F4: caută după IP (început de adresă)
// GET /api/active?id_client=2    — activele unui client
active.get("/", async (req, res) => {
  const { ip, id_client } = req.query;
  if (typeof ip === "string" && ip.trim()) {
    res.json(await query("SELECT * FROM cauta_activ_ip($1)", [ip.trim()]));
    return;
  }
  const clientId = id_client !== undefined ? idParam(id_client) : null;
  res.json(
    await query(
      `SELECT a.*, c.denumire AS client
         FROM activ a JOIN client c ON c.id = a.id_client
        WHERE $1::int IS NULL OR a.id_client = $1
        ORDER BY c.denumire, a.denumire`,
      [clientId],
    ),
  );
});

active.get("/:id", async (req, res) => {
  res.json(await getById("activ", idParam(req.params.id), "Activul"));
});

// Vulnerabilitățile găsite la scanarea unui activ
active.get("/:id/vulnerabilitati", async (req, res) => {
  const id = idParam(req.params.id);
  await getById("activ", id, "Activul");
  res.json(
    await query(
      `SELECT vd.*, v.cod_cve, v.denumire, v.scor_cvss
         FROM vulnerabilitate_detectata vd
         JOIN vulnerabilitate v ON v.id = vd.id_vulnerabilitate
        WHERE vd.id_activ = $1
        ORDER BY v.scor_cvss DESC`,
      [id],
    ),
  );
});

active.post("/", async (req, res) => {
  res.status(201).json(await insertRow("activ", defined(activSchema.parse(req.body))));
});

active.patch("/:id", async (req, res) => {
  const data = defined(activSchema.partial().parse(req.body));
  res.json(await updateRow("activ", { id: idParam(req.params.id) }, data, "Activul"));
});

active.delete("/:id", async (req, res) => {
  await deleteRow("activ", { id: idParam(req.params.id) }, "Activul");
  res.status(204).end();
});

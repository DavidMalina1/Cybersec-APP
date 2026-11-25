import { Router } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined } from "../crud.js";
import { idParam } from "../errors.js";
import { clientSchema } from "../schemas.js";

export const clienti = Router();

// GET /api/clienti?q=gamma   — F4: caută după denumire sau CUI (fără q: toți clienții)
clienti.get("/", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const rows = q
    ? await query("SELECT * FROM cauta_client($1)", [q])
    : await query("SELECT * FROM client ORDER BY denumire");
  res.json(rows);
});

clienti.get("/:id", async (req, res) => {
  res.json(await getById("client", idParam(req.params.id), "Clientul"));
});

// Activele unui client
clienti.get("/:id/active", async (req, res) => {
  const id = idParam(req.params.id);
  await getById("client", id, "Clientul");
  res.json(await query("SELECT * FROM activ WHERE id_client = $1 ORDER BY denumire", [id]));
});

// F7: istoricul incidentelor și al vulnerabilităților unui client
clienti.get("/:id/istoric", async (req, res) => {
  const id = idParam(req.params.id);
  await getById("client", id, "Clientul");
  res.json(await query("SELECT * FROM v_istoric_client WHERE id_client = $1 ORDER BY data DESC", [id]));
});

// Partea procedurală: scorul de risc calculat de funcția scor_risc_client
clienti.get("/:id/risc", async (req, res) => {
  const id = idParam(req.params.id);
  const [row] = await query("SELECT scor_risc_client($1) AS scor_risc", [id]);
  res.json({ id_client: id, scor_risc: row.scor_risc });
});

// F1: adăugare, modificare, ștergere
clienti.post("/", async (req, res) => {
  res.status(201).json(await insertRow("client", defined(clientSchema.parse(req.body))));
});

clienti.patch("/:id", async (req, res) => {
  const data = defined(clientSchema.partial().parse(req.body));
  res.json(await updateRow("client", { id: idParam(req.params.id) }, data, "Clientul"));
});

clienti.delete("/:id", async (req, res) => {
  await deleteRow("client", { id: idParam(req.params.id) }, "Clientul");
  res.status(204).end();
});

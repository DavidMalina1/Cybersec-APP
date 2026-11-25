import { Router } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined } from "../crud.js";
import { idParam } from "../errors.js";
import { analistSchema } from "../schemas.js";

export const analisti = Router();

analisti.get("/", async (_req, res) => {
  res.json(await query("SELECT * FROM analist ORDER BY nume, prenume"));
});

analisti.get("/:id", async (req, res) => {
  res.json(await getById("analist", idParam(req.params.id), "Analistul"));
});

// F5: incidentele deschise sau în lucru atribuite analistului
analisti.get("/:id/incidente", async (req, res) => {
  const id = idParam(req.params.id);
  await getById("analist", id, "Analistul");
  res.json(await query("SELECT * FROM incidente_analist($1)", [id]));
});

analisti.post("/", async (req, res) => {
  res.status(201).json(await insertRow("analist", defined(analistSchema.parse(req.body))));
});

analisti.patch("/:id", async (req, res) => {
  const data = defined(analistSchema.partial().parse(req.body));
  res.json(await updateRow("analist", { id: idParam(req.params.id) }, data, "Analistul"));
});

analisti.delete("/:id", async (req, res) => {
  await deleteRow("analist", { id: idParam(req.params.id) }, "Analistul");
  res.status(204).end();
});

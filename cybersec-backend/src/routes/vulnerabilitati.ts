import { Router } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined } from "../crud.js";
import { idParam } from "../errors.js";
import { vulnerabilitateSchema } from "../schemas.js";

// Catalogul de vulnerabilități cunoscute (CVE-uri), independent de clienți.
export const vulnerabilitati = Router();

vulnerabilitati.get("/", async (_req, res) => {
  res.json(await query("SELECT * FROM vulnerabilitate ORDER BY scor_cvss DESC, cod_cve"));
});

vulnerabilitati.get("/:id", async (req, res) => {
  res.json(await getById("vulnerabilitate", idParam(req.params.id), "Vulnerabilitatea"));
});

vulnerabilitati.post("/", async (req, res) => {
  const data = defined(vulnerabilitateSchema.parse(req.body));
  res.status(201).json(await insertRow("vulnerabilitate", data));
});

vulnerabilitati.patch("/:id", async (req, res) => {
  const data = defined(vulnerabilitateSchema.partial().parse(req.body));
  res.json(await updateRow("vulnerabilitate", { id: idParam(req.params.id) }, data, "Vulnerabilitatea"));
});

vulnerabilitati.delete("/:id", async (req, res) => {
  await deleteRow("vulnerabilitate", { id: idParam(req.params.id) }, "Vulnerabilitatea");
  res.status(204).end();
});

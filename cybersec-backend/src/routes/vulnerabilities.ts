import { Router } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined } from "../crud.js";
import { idParam } from "../errors.js";
import { vulnerabilitySchema } from "../schemas.js";

// The catalog of known vulnerabilities (CVEs), independent of clients.
export const vulnerabilities = Router();

vulnerabilities.get("/", async (_req, res) => {
  res.json(await query("SELECT * FROM vulnerabilities ORDER BY cvss_score DESC, cve_code"));
});

vulnerabilities.get("/:id", async (req, res) => {
  res.json(await getById("vulnerabilities", idParam(req.params.id), "Vulnerability"));
});

vulnerabilities.post("/", async (req, res) => {
  const data = defined(vulnerabilitySchema.parse(req.body));
  res.status(201).json(await insertRow("vulnerabilities", data));
});

vulnerabilities.patch("/:id", async (req, res) => {
  const data = defined(vulnerabilitySchema.partial().parse(req.body));
  res.json(await updateRow("vulnerabilities", { id: idParam(req.params.id) }, data, "Vulnerability"));
});

vulnerabilities.delete("/:id", async (req, res) => {
  await deleteRow("vulnerabilities", { id: idParam(req.params.id) }, "Vulnerability");
  res.status(204).end();
});

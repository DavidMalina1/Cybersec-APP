import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined, sendPage } from "../crud.js";
import { idParam } from "../errors.js";
import { CVE_PATTERN, fetchCve } from "../nvd.js";
import { adminOnly } from "../auth.js";
import { vulnerabilitySchema } from "../schemas.js";

// The catalog of known vulnerabilities (CVEs), independent of clients.
export const vulnerabilities = Router();

vulnerabilities.get("/", async (req, res) => {
  await sendPage(res, req.query, "SELECT * FROM vulnerabilities ORDER BY cvss_score DESC, cve_code");
});

// POST /api/vulnerabilities/import {"cve_code":"CVE-2021-44228"}
// Looks the CVE up in the NVD and adds it to the catalog (201), or refreshes it if it is already there (200).
vulnerabilities.post("/import", adminOnly, async (req, res) => {
  const { cve_code } = z
    .object({
      cve_code: z
        .string()
        .trim()
        .toUpperCase()
        .regex(CVE_PATTERN, "Must look like CVE-2021-44228")
        .max(20),
    })
    .parse(req.body);
  const cve = await fetchCve(cve_code);
  const [row] = await query<Record<string, unknown> & { inserted: boolean }>(
    `INSERT INTO vulnerabilities (cve_code, description, cvss_score) VALUES ($1, $2, $3)
     ON CONFLICT (cve_code) DO UPDATE SET description = EXCLUDED.description, cvss_score = EXCLUDED.cvss_score
     RETURNING *, (xmax = 0) AS inserted`,
    [cve.cve_code, cve.description, cve.cvss_score],
  );
  const { inserted, ...vulnerability } = row;
  res.status(inserted ? 201 : 200).json({ ...vulnerability, cvss_version: cve.cvss_version, imported: inserted ? "added" : "updated" });
});

vulnerabilities.get("/:id", async (req, res) => {
  res.json(await getById("vulnerabilities", idParam(req.params.id), "Vulnerability"));
});

vulnerabilities.post("/", adminOnly, async (req, res) => {
  const data = defined(vulnerabilitySchema.parse(req.body));
  res.status(201).json(await insertRow("vulnerabilities", data));
});

vulnerabilities.patch("/:id", adminOnly, async (req, res) => {
  const data = defined(vulnerabilitySchema.partial().parse(req.body));
  res.json(await updateRow("vulnerabilities", { id: idParam(req.params.id) }, data, "Vulnerability"));
});

vulnerabilities.delete("/:id", adminOnly, async (req, res) => {
  await deleteRow("vulnerabilities", { id: idParam(req.params.id) }, "Vulnerability");
  res.status(204).end();
});

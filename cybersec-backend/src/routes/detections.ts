import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { insertRow, deleteRow, defined, sendPage } from "../crud.js";
import { idParam } from "../errors.js";
import { adminOnly } from "../auth.js";
import { detectionSchema, DETECTION_STATUSES } from "../schemas.js";

// The vulnerabilities found when scanning assets (the M:N link table).
export const detections = Router();

// GET /api/detections?asset_id=7&status=open
detections.get("/", async (req, res) => {
  const f = z
    .object({
      asset_id: z.coerce.number().int().positive().max(2_147_483_647).optional(),
      status: z.enum(DETECTION_STATUSES).optional(),
    })
    .parse(req.query);
  await sendPage(
    res,
    req.query,
    `SELECT dv.*, a.name AS asset, c.name AS client, v.cve_code, v.cvss_score
       FROM detected_vulnerabilities dv
       JOIN assets a          ON a.id = dv.asset_id
       JOIN clients c         ON c.id = a.client_id
       JOIN vulnerabilities v ON v.id = dv.vulnerability_id
      WHERE ($1::int  IS NULL OR dv.asset_id = $1)
        AND ($2::text IS NULL OR dv.status = $2)
      ORDER BY v.cvss_score DESC, dv.asset_id, dv.vulnerability_id`,
    [f.asset_id ?? null, f.status ?? null],
  );
});

// F3: record a vulnerability found by a scan (admins and analysts)
detections.post("/", async (req, res) => {
  res.status(201).json(await insertRow("detected_vulnerabilities", defined(detectionSchema.parse(req.body))));
});

// F6: mark as remediated through the mark_remediated function
detections.patch("/:assetId/:vulnerabilityId/remediate", async (req, res) => {
  const assetId = idParam(req.params.assetId);
  const vulnerabilityId = idParam(req.params.vulnerabilityId);
  await query("SELECT mark_remediated($1, $2)", [assetId, vulnerabilityId]);
  res.json({ asset_id: assetId, vulnerability_id: vulnerabilityId, status: "remediated" });
});

detections.delete("/:assetId/:vulnerabilityId", adminOnly, async (req, res) => {
  await deleteRow(
    "detected_vulnerabilities",
    { asset_id: idParam(req.params.assetId), vulnerability_id: idParam(req.params.vulnerabilityId) },
    "Detection",
  );
  res.status(204).end();
});

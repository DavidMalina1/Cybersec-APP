import { Router } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined, sendPage } from "../crud.js";
import { idParam } from "../errors.js";
import { adminOnly } from "../auth.js";
import { assetSchema } from "../schemas.js";

export const assets = Router();

// GET /api/assets?ip=192.168.1        — F4: search by IP (start of the address)
// GET /api/assets?ip=192.168.1.0/24   — every asset inside a subnet (CIDR)
// GET /api/assets?client_id=2    — a client's assets
assets.get("/", async (req, res) => {
  const { ip, client_id } = req.query;
  const clientId = client_id !== undefined ? idParam(client_id) : null;
  if (typeof ip === "string" && ip.trim()) {
    // Both filters together: an IP search within one client's assets
    await sendPage(
      res,
      req.query,
      "SELECT * FROM search_assets_by_ip($1) WHERE $2::int IS NULL OR client_id = $2 ORDER BY ip_address, id",
      [ip.trim(), clientId],
    );
    return;
  }
  await sendPage(
    res,
    req.query,
    `SELECT a.*, c.name AS client
       FROM assets a JOIN clients c ON c.id = a.client_id
      WHERE $1::int IS NULL OR a.client_id = $1
      ORDER BY c.name, a.name, a.id`,
    [clientId],
  );
});

assets.get("/:id", async (req, res) => {
  res.json(await getById("assets", idParam(req.params.id), "Asset"));
});

// The vulnerabilities found when scanning an asset
assets.get("/:id/vulnerabilities", async (req, res) => {
  const id = idParam(req.params.id);
  await getById("assets", id, "Asset");
  res.json(
    await query(
      `SELECT dv.*, v.cve_code, v.description, v.cvss_score
         FROM detected_vulnerabilities dv
         JOIN vulnerabilities v ON v.id = dv.vulnerability_id
        WHERE dv.asset_id = $1
        ORDER BY v.cvss_score DESC`,
      [id],
    ),
  );
});

assets.post("/", adminOnly, async (req, res) => {
  res.status(201).json(await insertRow("assets", defined(assetSchema.parse(req.body))));
});

assets.patch("/:id", adminOnly, async (req, res) => {
  const data = defined(assetSchema.partial().parse(req.body));
  res.json(await updateRow("assets", { id: idParam(req.params.id) }, data, "Asset"));
});

assets.delete("/:id", adminOnly, async (req, res) => {
  await deleteRow("assets", { id: idParam(req.params.id) }, "Asset");
  res.status(204).end();
});

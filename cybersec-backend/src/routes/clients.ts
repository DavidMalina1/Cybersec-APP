import { Router, type Request } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, defined, sendPage } from "../crud.js";
import { idParam, notFound } from "../errors.js";
import { adminOnly, incidentScope } from "../auth.js";
import { clientSchema } from "../schemas.js";
import { assertEmailDomainExists } from "../email.js";

export const clients = Router();

// Clients' contact details (tax ID, phone, email) are confidential: only admins see them.
// Analysts get the id and the name, which is all their work needs.
const isAdmin = (req: Request) => req.user?.role === "admin";
const columns = (req: Request) => (isAdmin(req) ? "*" : "id, name");

// GET /api/clients?q=gamma   — F4: search by name, or by exact tax ID (admins only)
clients.get("/", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!q) await sendPage(res, req.query, `SELECT ${columns(req)} FROM clients ORDER BY name, id`);
  else if (isAdmin(req)) await sendPage(res, req.query, "SELECT * FROM search_clients($1) ORDER BY name, id", [q]);
  // An analyst searches by name only: a tax-ID search would reveal which client has that tax ID
  else
    await sendPage(
      res,
      req.query,
      `SELECT id, name FROM clients
        WHERE lower(name) LIKE '%' || escape_like(lower($1)) || '%' ESCAPE '\\'
        ORDER BY name, id`,
      [q],
    );
});

async function getClient(req: Request, id: number) {
  const [row] = await query(`SELECT ${columns(req)} FROM clients WHERE id = $1`, [id]);
  if (!row) throw notFound("Client");
  return row;
}

clients.get("/:id", async (req, res) => {
  res.json(await getClient(req, idParam(req.params.id)));
});

// A client's assets
clients.get("/:id/assets", async (req, res) => {
  const id = idParam(req.params.id);
  await getClient(req, id);
  // (with the client's name, as in /api/assets, so a CSV export has it)
  res.json(
    await query(
      "SELECT a.*, c.name AS client FROM assets a JOIN clients c ON c.id = a.client_id WHERE a.client_id = $1 ORDER BY a.name",
      [id],
    ),
  );
});

// F7: a client's incident and vulnerability history (an analyst sees only their own and unassigned incidents)
clients.get("/:id/history", async (req, res) => {
  const id = idParam(req.params.id);
  await getClient(req, id);
  res.json(
    await query(
      `SELECT client_id, client, asset_id, asset, event_type, date, details, severity, status
         FROM v_client_history h
        WHERE client_id = $1
          AND (event_type <> 'incident' OR $2::int IS NULL OR h.analyst_id = $2 OR h.analyst_id IS NULL)
        ORDER BY date DESC`,
      [id, incidentScope(req)],
    ),
  );
});

// The procedural part: risk score computed by the client_risk_score function (admins only: business-sensitive)
clients.get("/:id/risk", adminOnly, async (req, res) => {
  const id = idParam(req.params.id);
  const [row] = await query("SELECT client_risk_score($1) AS risk_score", [id]);
  res.json({ client_id: id, risk_score: row.risk_score });
});

// F1: create, update, delete
clients.post("/", adminOnly, async (req, res) => {
  const data = defined(clientSchema.parse(req.body));
  if (data.email) await assertEmailDomainExists(data.email as string);
  res.status(201).json(await insertRow("clients", data));
});

clients.patch("/:id", adminOnly, async (req, res) => {
  const data = defined(clientSchema.partial().parse(req.body));
  if (data.email) await assertEmailDomainExists(data.email as string);
  res.json(await updateRow("clients", { id: idParam(req.params.id) }, data, "Client"));
});

clients.delete("/:id", adminOnly, async (req, res) => {
  await deleteRow("clients", { id: idParam(req.params.id) }, "Client");
  res.status(204).end();
});

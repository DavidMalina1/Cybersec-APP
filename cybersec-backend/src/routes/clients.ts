import { Router } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined, sendPage } from "../crud.js";
import { idParam } from "../errors.js";
import { adminOnly } from "../auth.js";
import { clientSchema } from "../schemas.js";

export const clients = Router();

// GET /api/clients?q=gamma   — F4: search by name or tax ID (without q: all clients)
clients.get("/", async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (q) await sendPage(res, req.query, "SELECT * FROM search_clients($1) ORDER BY name, id", [q]);
  else await sendPage(res, req.query, "SELECT * FROM clients ORDER BY name, id");
});

clients.get("/:id", async (req, res) => {
  res.json(await getById("clients", idParam(req.params.id), "Client"));
});

// A client's assets
clients.get("/:id/assets", async (req, res) => {
  const id = idParam(req.params.id);
  await getById("clients", id, "Client");
  res.json(await query("SELECT * FROM assets WHERE client_id = $1 ORDER BY name", [id]));
});

// F7: a client's incident and vulnerability history
clients.get("/:id/history", async (req, res) => {
  const id = idParam(req.params.id);
  await getById("clients", id, "Client");
  res.json(await query("SELECT * FROM v_client_history WHERE client_id = $1 ORDER BY date DESC", [id]));
});

// The procedural part: risk score computed by the client_risk_score function
clients.get("/:id/risk", async (req, res) => {
  const id = idParam(req.params.id);
  const [row] = await query("SELECT client_risk_score($1) AS risk_score", [id]);
  res.json({ client_id: id, risk_score: row.risk_score });
});

// F1: create, update, delete
clients.post("/", adminOnly, async (req, res) => {
  res.status(201).json(await insertRow("clients", defined(clientSchema.parse(req.body))));
});

clients.patch("/:id", adminOnly, async (req, res) => {
  const data = defined(clientSchema.partial().parse(req.body));
  res.json(await updateRow("clients", { id: idParam(req.params.id) }, data, "Client"));
});

clients.delete("/:id", adminOnly, async (req, res) => {
  await deleteRow("clients", { id: idParam(req.params.id) }, "Client");
  res.status(204).end();
});

import { Router } from "express";
import { query } from "../db.js";
import { insertRow, updateRow, deleteRow, getById, defined } from "../crud.js";
import { idParam } from "../errors.js";
import { adminOnly } from "../auth.js";
import { analystSchema } from "../schemas.js";
import { DEADLINE } from "./reports.js";

export const analysts = Router();

analysts.get("/", async (_req, res) => {
  res.json(await query("SELECT * FROM analysts ORDER BY last_name, first_name"));
});

analysts.get("/:id", async (req, res) => {
  res.json(await getById("analysts", idParam(req.params.id), "Analyst"));
});

// F5: the open or in-progress incidents assigned to the analyst
analysts.get("/:id/incidents", async (req, res) => {
  const id = idParam(req.params.id);
  await getById("analysts", id, "Analyst");
  res.json(await query(`SELECT i.*, ${DEADLINE} FROM analyst_incidents($1) i ORDER BY due_at`, [id]));
});

analysts.post("/", adminOnly, async (req, res) => {
  res.status(201).json(await insertRow("analysts", defined(analystSchema.parse(req.body))));
});

analysts.patch("/:id", adminOnly, async (req, res) => {
  const data = defined(analystSchema.partial().parse(req.body));
  res.json(await updateRow("analysts", { id: idParam(req.params.id) }, data, "Analyst"));
});

analysts.delete("/:id", adminOnly, async (req, res) => {
  await deleteRow("analysts", { id: idParam(req.params.id) }, "Analyst");
  res.status(204).end();
});

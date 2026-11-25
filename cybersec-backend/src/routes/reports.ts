import { Router } from "express";
import { query } from "../db.js";

export const reports = Router();

// F8: incidents per month, by severity (the data behind the chart)
reports.get("/monthly", async (_req, res) => {
  res.json(await query("SELECT * FROM v_monthly_report"));
});

// Clients ranked by risk score
reports.get("/risk", async (_req, res) => {
  res.json(await query("SELECT * FROM v_client_risk ORDER BY risk_score DESC"));
});

// Every incident that is not resolved yet
reports.get("/open-incidents", async (_req, res) => {
  res.json(await query("SELECT * FROM v_open_incidents ORDER BY occurred_at DESC"));
});

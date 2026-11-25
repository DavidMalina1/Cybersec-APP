import { Router } from "express";
import { query } from "../db.js";

export const rapoarte = Router();

// F8: incidentele pe lună, pe gravitate (datele pentru grafic)
rapoarte.get("/lunar", async (_req, res) => {
  res.json(await query("SELECT * FROM v_raport_lunar"));
});

// Clasamentul clienților după scorul de risc
rapoarte.get("/risc", async (_req, res) => {
  res.json(await query("SELECT * FROM v_risc_clienti ORDER BY scor_risc DESC"));
});

// Toate incidentele încă nerezolvate
rapoarte.get("/incidente-deschise", async (_req, res) => {
  res.json(await query("SELECT * FROM v_incidente_deschise ORDER BY data_ora DESC"));
});

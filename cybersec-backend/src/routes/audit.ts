import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { adminOnly } from "../auth.js";

// The audit log across all incidents (admins only). Filled by the trg_incidents_audit trigger.
export const audit = Router();

// GET /api/audit?limit=100&user=maria@cybersec.ro
audit.get("/", adminOnly, async (req, res) => {
  const f = z
    .object({
      limit: z.coerce.number().int().min(1).max(500).default(100),
      user: z.string().trim().min(1).optional(),
    })
    .parse(req.query);
  res.json(
    await query(
      `SELECT e.id, e.incident_id, e.changed_at, e.changed_by_email, e.action, e.old_status, e.new_status, e.changes,
              -- the incident as it is now; for a deleted one, as it was when deleted
              coalesce(i.type, e.changes->>'type') AS incident_type,
              c.name AS client
         FROM incident_events e
         LEFT JOIN incidents i ON i.id = e.incident_id
         LEFT JOIN assets a    ON a.id = i.asset_id
         LEFT JOIN clients c   ON c.id = a.client_id
        WHERE $2::text IS NULL OR lower(e.changed_by_email) LIKE '%' || escape_like(lower($2)) || '%' ESCAPE '\\'  -- any part of the email
        ORDER BY e.changed_at DESC, e.id DESC
        LIMIT $1`,
      [f.limit, f.user ?? null],
    ),
  );
});

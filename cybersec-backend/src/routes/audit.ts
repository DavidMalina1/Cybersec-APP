import { Router } from "express";
import { z } from "zod";
import { sendPage } from "../crud.js";
import { adminOnly } from "../auth.js";

// The audit log across all incidents (admins only). Filled by the trg_incidents_audit trigger.
export const audit = Router();

// GET /api/audit?limit=100&user=maria@cybersec.ro
audit.get("/", adminOnly, async (req, res) => {
  const { user } = z.object({ user: z.string().trim().min(1).optional() }).parse(req.query);
  await sendPage(
    res,
    req.query,
    `SELECT e.id, e.incident_id, e.changed_at, e.changed_by_email, e.action, e.old_status, e.new_status, e.changes,
            -- the incident as it is now; for a deleted one, as it was when deleted
            coalesce(i.type, e.changes->>'type') AS incident_type,
            c.name AS client
       FROM incident_events e
       LEFT JOIN incidents i ON i.id = e.incident_id
       LEFT JOIN assets a    ON a.id = i.asset_id
       LEFT JOIN clients c   ON c.id = a.client_id
      WHERE $1::text IS NULL OR lower(e.changed_by_email) LIKE '%' || escape_like(lower($1)) || '%' ESCAPE '\\'  -- any part of the email
      ORDER BY e.changed_at DESC, e.id DESC`,
    [user ?? null],
  );
});

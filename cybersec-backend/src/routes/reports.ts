import { Router } from "express";
import { query } from "../db.js";
import { HttpError } from "../errors.js";
import { DEADLINE, SELECT_INCIDENT } from "../incidentSql.js";
import { adminOnly, analystScope, INCIDENT_SCOPE } from "../auth.js";

export const reports = Router();

// The monthly report, the risk ranking and the team workload are business-sensitive: admins only.
// Analysts get their own work (/my-work) and the unresolved incidents they may see.

// F8: incidents per month, by severity (the data behind the chart)
reports.get("/monthly", adminOnly, async (_req, res) => {
  res.json(await query("SELECT * FROM v_monthly_report"));
});

// Clients ranked by risk score
reports.get("/risk", adminOnly, async (_req, res) => {
  res.json(await query("SELECT * FROM v_client_risk ORDER BY risk_score DESC"));
});

// Every incident that is not resolved yet (that the caller may see), the most urgent deadline first
reports.get("/open-incidents", async (req, res) => {
  res.json(
    await query(`SELECT i.*, ${DEADLINE} FROM v_open_incidents i WHERE ${INCIDENT_SCOPE(1)} ORDER BY due_at, id`, [
      analystScope(req),
    ]),
  );
});

// Each incident with what the workload counts need. "Resolved recently" means someone set it to
// resolved in the last 30 days (from the audit log; an incident created as resolved does not count).
const WORK = `
  WITH work AS (
    SELECT i.analyst_id, i.status,
           i.status <> 'resolved' AND d.due_at < now() AS overdue,
           i.status <> 'resolved' AND d.due_at BETWEEN now() AND now() + interval '24 hours' AS due_soon,
           i.status = 'resolved' AND EXISTS (
             SELECT 1 FROM incident_events e
              WHERE e.incident_id = i.id AND e.action <> 'created' AND e.new_status = 'resolved'
                AND e.old_status IS DISTINCT FROM 'resolved' AND e.changed_at > now() - interval '30 days'
           ) AS resolved_recently
      FROM incidents i
     CROSS JOIN LATERAL incident_due_at(i.occurred_at, i.severity) AS d(due_at)
  )`;
const COUNTS = `
  count(*) FILTER (WHERE w.status = 'open')        AS open,
  count(*) FILTER (WHERE w.status = 'in progress') AS in_progress,
  count(*) FILTER (WHERE w.overdue)                AS overdue,
  count(*) FILTER (WHERE w.due_soon)               AS due_soon,
  count(*) FILTER (WHERE w.resolved_recently)      AS resolved_30d`;

// The logged-in analyst's own work: counts, and their unresolved incidents by deadline
reports.get("/my-work", async (req, res) => {
  const analystId = req.user?.analyst_id;
  if (!analystId) throw new HttpError(404, "Your login is not linked to an analyst");
  const [[counts], queue] = await Promise.all([
    query(`${WORK} SELECT ${COUNTS} FROM work w WHERE w.analyst_id = $1`, [analystId]),
    query(`${SELECT_INCIDENT} WHERE i.analyst_id = $1 AND i.status <> 'resolved' ORDER BY due_at, i.id`, [analystId]),
  ]);
  res.json({ analyst_id: analystId, counts, queue });
});

// The team's workload: one row per analyst, plus one for unassigned incidents (analyst_id null)
reports.get("/workload", adminOnly, async (_req, res) => {
  res.json(
    await query(
      `${WORK}
       SELECT * FROM (
         SELECT an.id AS analyst_id, an.first_name || ' ' || an.last_name AS analyst, ${COUNTS}
           FROM analysts an
           LEFT JOIN work w ON w.analyst_id = an.id
          GROUP BY an.id
         UNION ALL
         SELECT NULL, NULL, ${COUNTS} FROM work w WHERE w.analyst_id IS NULL
       ) t
       ORDER BY analyst_id IS NULL, overdue DESC, open + in_progress DESC, analyst`,
    ),
  );
});

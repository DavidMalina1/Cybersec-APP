// The SQL shared by every route that reads incidents.

/** An incident's deadline (set by its severity) and whether it has passed; "i" is the incident row. */
export const DEADLINE = `incident_due_at(i.occurred_at, i.severity) AS due_at,
       i.status <> 'resolved' AND incident_due_at(i.occurred_at, i.severity) < now() AS overdue`;

/** Every incident with its asset, client, analyst and deadline; add WHERE / ORDER BY. */
export const SELECT_INCIDENT = `
  SELECT i.*, a.name AS asset, a.ip_address, c.id AS client_id, c.name AS client,
         an.first_name || ' ' || an.last_name AS analyst, ${DEADLINE}
    FROM incidents i
    JOIN assets a        ON a.id = i.asset_id
    JOIN clients c       ON c.id = a.client_id
    LEFT JOIN analysts an ON an.id = i.analyst_id`;

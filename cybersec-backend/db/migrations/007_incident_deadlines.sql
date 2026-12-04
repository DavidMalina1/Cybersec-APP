-- Deadlines (SLA): an incident must be resolved within a time that depends on its severity,
-- counted from when it occurred. Computed when read, so changing the severity moves the deadline.
--   critical 4 h · high 24 h · medium 72 h (3 days) · low 168 h (7 days) · no severity: as medium
-- Hours, not days: exact regardless of time zones and daylight-saving changes.

CREATE OR REPLACE FUNCTION public.incident_sla(p_severity TEXT)
RETURNS INTERVAL LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT CASE p_severity
               WHEN 'critical' THEN interval '4 hours'
               WHEN 'high'     THEN interval '24 hours'
               WHEN 'low'      THEN interval '168 hours'
               ELSE                 interval '72 hours'   -- medium, or no severity yet
           END;
$$;

CREATE OR REPLACE FUNCTION public.incident_due_at(p_occurred_at TIMESTAMPTZ, p_severity TEXT)
RETURNS TIMESTAMPTZ LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT p_occurred_at + public.incident_sla(p_severity);
$$;

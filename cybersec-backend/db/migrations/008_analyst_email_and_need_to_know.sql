-- 1. Every analyst must have a valid email address.
--    NOT VALID: the rule applies to every new or changed analyst at once, while analysts saved earlier
--    without an email (or with a bad one) are kept until they are edited. Find them with:
--      SELECT * FROM analysts WHERE email IS NULL OR email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';
--    then, once they are fixed:  ALTER TABLE analysts VALIDATE CONSTRAINT analysts_email_check;
ALTER TABLE public.analysts
    ADD CONSTRAINT analysts_email_check
    CHECK (email IS NOT NULL AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') NOT VALID;

-- 2. "Maria@x.ro" and "maria@x.ro" are the same address: unique regardless of capitals.
ALTER TABLE public.analysts DROP CONSTRAINT analysts_email_key;
CREATE UNIQUE INDEX analysts_email_key ON public.analysts (lower(email));

-- 3. Need-to-know: the backend shows an analyst only their own and unassigned incidents, also in a
--    client's history, so the view now says which incident each row is and who it is assigned to.
--    (New columns are added at the end; the existing ones are unchanged.)
CREATE OR REPLACE VIEW public.v_client_history WITH (security_invoker = true) AS
SELECT c.id AS client_id, c.name AS client, a.id AS asset_id, a.name AS asset,
       'incident'::text AS event_type, i.occurred_at AS date,
       i.type || ': ' || coalesce(i.description, '') AS details,
       i.severity, i.status,
       i.id AS incident_id, i.analyst_id
FROM public.incidents i
JOIN public.assets a  ON a.id = i.asset_id
JOIN public.clients c ON c.id = a.client_id
UNION ALL
SELECT c.id, c.name, a.id, a.name,
       'vulnerability', dv.detected_on::timestamp AT TIME ZONE 'Europe/Bucharest', -- that day, in Romania
       v.cve_code || ': ' || coalesce(v.description, ''),
       'CVSS ' || v.cvss_score, dv.status,
       NULL::integer, NULL::integer
FROM public.detected_vulnerabilities dv
JOIN public.assets a          ON a.id = dv.asset_id
JOIN public.clients c         ON c.id = a.client_id
JOIN public.vulnerabilities v ON v.id = dv.vulnerability_id;

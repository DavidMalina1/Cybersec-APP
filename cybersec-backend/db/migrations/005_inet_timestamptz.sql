-- Better column types:
--  * assets.ip_address VARCHAR -> INET: Postgres validates the address, sorts it numerically and can
--    search a whole subnet ("192.168.1.0/24"), with a GiST index;
--  * incidents.occurred_at TIMESTAMP -> TIMESTAMPTZ: an exact moment. The existing values were entered as
--    Romanian local time, so they are converted as Europe/Bucharest (09:15 stays 09:15 in Romania).
--  * v_client_risk computed in one grouped query instead of one function call per client.
-- The views and functions that use these columns are dropped and recreated around the type change.
-- (Changing a column type does not fire the audit trigger.)

DROP FUNCTION IF EXISTS public.analyst_incidents(INTEGER);
DROP VIEW IF EXISTS public.v_open_incidents;
DROP VIEW IF EXISTS public.v_client_history;
DROP VIEW IF EXISTS public.v_monthly_report;
DROP VIEW IF EXISTS public.v_client_risk;
DROP FUNCTION IF EXISTS public.search_assets_by_ip(TEXT);
DROP INDEX IF EXISTS public.idx_assets_ip;

ALTER TABLE public.assets    ALTER COLUMN ip_address  TYPE INET        USING ip_address::inet;
ALTER TABLE public.incidents ALTER COLUMN occurred_at TYPE TIMESTAMPTZ USING occurred_at AT TIME ZONE 'Europe/Bucharest';

CREATE INDEX idx_assets_ip              ON public.assets USING gist (ip_address inet_ops);  -- subnet search

CREATE OR REPLACE FUNCTION public.search_assets_by_ip(p_ip TEXT)
RETURNS TABLE (id INTEGER, name VARCHAR, type VARCHAR, ip_address INET,
               operating_system VARCHAR, client_id INTEGER, client VARCHAR)
LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT a.id, a.name, a.type, a.ip_address, a.operating_system, a.client_id, c.name
    FROM public.assets a
    JOIN public.clients c ON c.id = a.client_id
    WHERE CASE WHEN position('/' IN p_ip) > 0 AND pg_input_is_valid(p_ip, 'cidr')
               THEN a.ip_address <<= p_ip::cidr                                     -- inside the subnet
               ELSE host(a.ip_address) LIKE public.escape_like(p_ip) || '%' ESCAPE '\'  -- starts with
          END
    ORDER BY a.ip_address;   -- INET sorts numerically: .5 before .80
$$;

CREATE OR REPLACE FUNCTION public.local_time(p_moment TIMESTAMPTZ)
RETURNS TIMESTAMP LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT p_moment AT TIME ZONE 'Europe/Bucharest';
$$;

CREATE OR REPLACE VIEW public.v_monthly_report WITH (security_invoker = true) AS
SELECT to_char(date_trunc('month', public.local_time(i.occurred_at)), 'YYYY-MM') AS month,
       count(*)                                                AS total,
       count(*) FILTER (WHERE i.severity = 'low')              AS low,
       count(*) FILTER (WHERE i.severity = 'medium')           AS medium,
       count(*) FILTER (WHERE i.severity = 'high')             AS high,
       count(*) FILTER (WHERE i.severity = 'critical')         AS critical
FROM public.incidents i
GROUP BY date_trunc('month', public.local_time(i.occurred_at))
ORDER BY month;

CREATE OR REPLACE VIEW public.v_open_incidents WITH (security_invoker = true) AS
SELECT i.id, i.occurred_at, i.type, i.description, i.severity, i.status,
       a.id AS asset_id, a.name AS asset, a.ip_address,
       c.id AS client_id, c.name AS client,
       i.analyst_id, an.first_name || ' ' || an.last_name AS analyst
FROM public.incidents i
JOIN public.assets a        ON a.id = i.asset_id
JOIN public.clients c       ON c.id = a.client_id
LEFT JOIN public.analysts an ON an.id = i.analyst_id
WHERE i.status <> 'resolved';

CREATE OR REPLACE FUNCTION public.analyst_incidents(p_analyst_id INTEGER)
RETURNS SETOF public.v_open_incidents LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT * FROM public.v_open_incidents
    WHERE analyst_id = p_analyst_id
    ORDER BY occurred_at DESC;
$$;

CREATE OR REPLACE VIEW public.v_client_history WITH (security_invoker = true) AS
SELECT c.id AS client_id, c.name AS client, a.id AS asset_id, a.name AS asset,
       'incident'::text AS event_type, i.occurred_at AS date,
       i.type || ': ' || coalesce(i.description, '') AS details,
       i.severity, i.status
FROM public.incidents i
JOIN public.assets a  ON a.id = i.asset_id
JOIN public.clients c ON c.id = a.client_id
UNION ALL
SELECT c.id, c.name, a.id, a.name,
       'vulnerability', dv.detected_on::timestamp AT TIME ZONE 'Europe/Bucharest', -- that day, in Romania
       v.cve_code || ': ' || coalesce(v.description, ''),
       'CVSS ' || v.cvss_score, dv.status
FROM public.detected_vulnerabilities dv
JOIN public.assets a          ON a.id = dv.asset_id
JOIN public.clients c         ON c.id = a.client_id
JOIN public.vulnerabilities v ON v.id = dv.vulnerability_id;

CREATE OR REPLACE VIEW public.v_client_risk WITH (security_invoker = true) AS
SELECT c.id, c.name, c.tax_id,
       count(DISTINCT a.id)                                       AS asset_count,
       count(v.id)                                                AS open_vulnerabilities,
       coalesce(sum(v.cvss_score), 0)                             AS risk_score
FROM public.clients c
LEFT JOIN public.assets a                    ON a.client_id = c.id
LEFT JOIN public.detected_vulnerabilities dv ON dv.asset_id = a.id AND dv.status = 'open'
LEFT JOIN public.vulnerabilities v           ON v.id = dv.vulnerability_id
GROUP BY c.id;

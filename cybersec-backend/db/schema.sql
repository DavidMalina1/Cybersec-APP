-- CyberSecurity APP - full database schema (PostgreSQL / Supabase)
-- Order matters: tables -> indexes -> functions -> views.
-- To use it: Supabase -> SQL Editor -> paste this file -> Run. Then run seed.sql for test data.

-- ============ TABLES ============
-- Order matters: parent tables first, then the tables that reference them.

CREATE TABLE clients (
    id      INTEGER GENERATED ALWAYS AS IDENTITY,
    name    VARCHAR(100) NOT NULL,
    tax_id  VARCHAR(15),
    phone   VARCHAR(20),            -- international format, e.g. +40722000111
    email   VARCHAR(100) NOT NULL,
    CONSTRAINT clients_pkey       PRIMARY KEY (id),
    CONSTRAINT clients_email_check CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    CONSTRAINT clients_phone_check CHECK (phone ~ '^\+[1-9][0-9]{6,14}$'),
    CONSTRAINT clients_name_check  CHECK (trim(name) <> '')
);
-- unique regardless of capitals (ro123 = RO123, Office@x.ro = office@x.ro)
CREATE UNIQUE INDEX clients_tax_id_key ON clients (upper(tax_id));
CREATE UNIQUE INDEX clients_email_key  ON clients (lower(email));


CREATE TABLE analysts (
    id              INTEGER GENERATED ALWAYS AS IDENTITY,
    last_name       VARCHAR(50) NOT NULL,
    first_name      VARCHAR(50) NOT NULL,
    email           VARCHAR(100) NOT NULL,
    specialization  VARCHAR(50),
    CONSTRAINT analysts_pkey        PRIMARY KEY (id),
    CONSTRAINT analysts_name_check  CHECK (trim(first_name) <> '' AND trim(last_name) <> ''),
    CONSTRAINT analysts_email_check CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
-- unique regardless of capitals: "Maria@x.ro" = "maria@x.ro"
CREATE UNIQUE INDEX analysts_email_key ON analysts (lower(email));

CREATE TABLE vulnerabilities (
    id           INTEGER GENERATED ALWAYS AS IDENTITY,
    cve_code     VARCHAR(20)  NOT NULL,
    description  VARCHAR(200),
    cvss_score   NUMERIC(3,1) NOT NULL,
    CONSTRAINT vulnerabilities_pkey             PRIMARY KEY (id),
    CONSTRAINT vulnerabilities_cve_code_key     UNIQUE (cve_code),
    CONSTRAINT vulnerabilities_cve_code_check   CHECK (cve_code ~ '^CVE-[0-9]{4}-[0-9]{4,}$'),
    CONSTRAINT vulnerabilities_cvss_score_check CHECK (cvss_score BETWEEN 0 AND 10)
);

CREATE TABLE assets (
    id                INTEGER GENERATED ALWAYS AS IDENTITY,
    name              VARCHAR(100) NOT NULL,
    type              VARCHAR(30),
    ip_address        INET,          -- validated by Postgres; allows subnet search (<<=)
    operating_system  VARCHAR(50),
    client_id         INTEGER NOT NULL,
    CONSTRAINT assets_pkey           PRIMARY KEY (id),
    CONSTRAINT assets_name_check     CHECK (trim(name) <> ''),
    CONSTRAINT assets_ip_address_check CHECK (masklen(ip_address) = CASE family(ip_address) WHEN 4 THEN 32 ELSE 128 END),
    CONSTRAINT assets_client_id_fkey FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
);

CREATE TABLE incidents (
    id           INTEGER GENERATED ALWAYS AS IDENTITY,
    occurred_at  TIMESTAMPTZ NOT NULL DEFAULT now(),  -- an exact moment, independent of time zones
    type         VARCHAR(50),
    description  TEXT,
    severity     VARCHAR(10),
    status       VARCHAR(12) NOT NULL DEFAULT 'open',
    asset_id     INTEGER NOT NULL,
    analyst_id   INTEGER,
    CONSTRAINT incidents_pkey            PRIMARY KEY (id),
    CONSTRAINT incidents_severity_check  CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    CONSTRAINT incidents_status_check    CHECK (status IN ('open', 'in progress', 'resolved')),
    CONSTRAINT incidents_asset_id_fkey   FOREIGN KEY (asset_id)   REFERENCES assets(id) ON DELETE CASCADE,
    CONSTRAINT incidents_analyst_id_fkey FOREIGN KEY (analyst_id) REFERENCES analysts(id)
);

CREATE TABLE detected_vulnerabilities (
    asset_id          INTEGER,
    vulnerability_id  INTEGER,
    detected_on       DATE NOT NULL DEFAULT CURRENT_DATE,
    status            VARCHAR(15) NOT NULL DEFAULT 'open',
    CONSTRAINT detected_vulnerabilities_pkey         PRIMARY KEY (asset_id, vulnerability_id),
    CONSTRAINT detected_vulnerabilities_status_check CHECK (status IN ('open', 'remediated')),
    CONSTRAINT detected_vulnerabilities_asset_id_fkey
        FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
    CONSTRAINT detected_vulnerabilities_vulnerability_id_fkey
        FOREIGN KEY (vulnerability_id) REFERENCES vulnerabilities(id)
);

-- RLS: the public Supabase API (anon key) sees nothing; only the backend connects, directly.
ALTER TABLE clients                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysts                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE vulnerabilities          ENABLE ROW LEVEL SECURITY;
ALTER TABLE assets                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents                ENABLE ROW LEVEL SECURITY;
ALTER TABLE detected_vulnerabilities ENABLE ROW LEVEL SECURITY;

-- ============ INDEXES ============
CREATE INDEX idx_assets_client          ON assets (client_id);
CREATE INDEX idx_incidents_asset        ON incidents (asset_id);
CREATE INDEX idx_incidents_analyst      ON incidents (analyst_id);
CREATE INDEX idx_detected_vulnerability ON detected_vulnerabilities (vulnerability_id);
CREATE INDEX idx_assets_ip              ON assets USING gist (ip_address inet_ops);  -- subnet search
CREATE INDEX idx_clients_name_lower     ON clients (lower(name));
CREATE INDEX idx_incidents_status       ON incidents (status);
CREATE INDEX idx_incidents_occurred_at  ON incidents (occurred_at);

-- ============ FUNCTIONS (the procedural part) ============

-- Risk score = sum of the CVSS scores of the open (not yet remediated) vulnerabilities on the client's assets
CREATE OR REPLACE FUNCTION public.client_risk_score(p_client_id INTEGER)
RETURNS NUMERIC LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    v_score NUMERIC := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = p_client_id) THEN
        RAISE EXCEPTION 'Client with id % does not exist', p_client_id USING ERRCODE = 'no_data_found';
    END IF;

    SELECT COALESCE(SUM(v.cvss_score), 0)
      INTO v_score
      FROM public.detected_vulnerabilities dv
      JOIN public.assets a          ON a.id = dv.asset_id
      JOIN public.vulnerabilities v ON v.id = dv.vulnerability_id
     WHERE a.client_id = p_client_id
       AND dv.status = 'open';

    RETURN v_score;
END;
$$;

-- Makes text safe inside LIKE: the user's % and _ are matched literally, not as wildcards
CREATE OR REPLACE FUNCTION public.escape_like(p_text TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT replace(replace(replace(p_text, '\', '\\'), '%', '\%'), '_', '\_');
$$;

-- F4: search clients by name (partial, case-insensitive) or by exact tax ID
CREATE OR REPLACE FUNCTION public.search_clients(p_text TEXT)
RETURNS SETOF public.clients LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT * FROM public.clients
    WHERE lower(name) LIKE '%' || public.escape_like(lower(p_text)) || '%' ESCAPE '\'
       OR upper(tax_id) = upper(p_text)
    ORDER BY name;
$$;

-- F4: search assets by IP: a subnet in CIDR form ("192.168.1.0/24") or the beginning of an address ("192.168.1")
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

-- F6: change an incident's status
CREATE OR REPLACE FUNCTION public.set_incident_status(p_incident_id INTEGER, p_status TEXT)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF p_status IS NULL OR p_status NOT IN ('open', 'in progress', 'resolved') THEN
        RAISE EXCEPTION 'Invalid status: %. Allowed values: open, in progress, resolved', p_status;
    END IF;

    UPDATE public.incidents SET status = p_status WHERE id = p_incident_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Incident with id % does not exist', p_incident_id USING ERRCODE = 'no_data_found';
    END IF;
END;
$$;

-- F6: mark a detected vulnerability as remediated
CREATE OR REPLACE FUNCTION public.mark_remediated(p_asset_id INTEGER, p_vulnerability_id INTEGER)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    UPDATE public.detected_vulnerabilities
       SET status = 'remediated'
     WHERE asset_id = p_asset_id AND vulnerability_id = p_vulnerability_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Vulnerability % was not detected on asset % (does not exist)',
                        p_vulnerability_id, p_asset_id USING ERRCODE = 'no_data_found';
    END IF;
END;
$$;

-- ============ VIEWS ============

-- The company works in Romania: reports group by Romanian days and months, not UTC ones.
CREATE OR REPLACE FUNCTION public.local_time(p_moment TIMESTAMPTZ)
RETURNS TIMESTAMP LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT p_moment AT TIME ZONE 'Europe/Bucharest';
$$;

-- F8: monthly report for the chart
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

-- F5: incidents that are not resolved yet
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

-- F5: an analyst's open incidents (depends on the view above)
CREATE OR REPLACE FUNCTION public.analyst_incidents(p_analyst_id INTEGER)
RETURNS SETOF public.v_open_incidents LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT * FROM public.v_open_incidents
    WHERE analyst_id = p_analyst_id
    ORDER BY occurred_at DESC;
$$;

-- F7: a client's history (incidents + vulnerabilities)
CREATE OR REPLACE VIEW public.v_client_history WITH (security_invoker = true) AS
SELECT c.id AS client_id, c.name AS client, a.id AS asset_id, a.name AS asset,
       'incident'::text AS event_type, i.occurred_at AS date,
       coalesce(i.type, 'Incident') || ': ' || coalesce(i.description, '') AS details,
       i.severity, i.status,
       i.id AS incident_id, i.analyst_id   -- the backend hides other analysts' incidents from analysts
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

-- Risk summary per client, in one pass over the data (same numbers as client_risk_score)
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

-- ============ ROLES (who may do what) ============
CREATE TABLE public.user_roles (
    user_id     UUID        NOT NULL,
    role        VARCHAR(10) NOT NULL,
    analyst_id  INTEGER,
    CONSTRAINT user_roles_pkey            PRIMARY KEY (user_id),
    CONSTRAINT user_roles_role_check      CHECK (role IN ('admin', 'analyst')),
    -- an analyst login must say which analyst it is
    CONSTRAINT user_roles_analyst_check   CHECK (role <> 'analyst' OR analyst_id IS NOT NULL),
    CONSTRAINT user_roles_admin_check     CHECK (role <> 'admin' OR analyst_id IS NULL),
    CONSTRAINT user_roles_analyst_id_key  UNIQUE (analyst_id),
    CONSTRAINT user_roles_user_id_fkey    FOREIGN KEY (user_id)    REFERENCES auth.users(id) ON DELETE CASCADE,
    -- deleting an analyst who still has a login is refused (409): remove the login's role first
    CONSTRAINT user_roles_analyst_id_fkey FOREIGN KEY (analyst_id) REFERENCES public.analysts(id)
);

-- Same rule as the other tables: the public Supabase API sees nothing, only the backend reads it.
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- Give a login a role, by email. Examples:
--   SELECT public.set_user_role('admin@example.com', 'admin');
--   SELECT public.set_user_role('maria.ionescu@cybersec.ro', 'analyst', 2);
CREATE OR REPLACE FUNCTION public.set_user_role(p_email TEXT, p_role TEXT, p_analyst_id INTEGER DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    v_user_id UUID;
BEGIN
    SELECT id INTO v_user_id FROM auth.users WHERE lower(email) = lower(p_email);
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'No login with the email % exists (create it in Authentication -> Users)', p_email
            USING ERRCODE = 'no_data_found';
    END IF;

    INSERT INTO public.user_roles (user_id, role, analyst_id)
    VALUES (v_user_id, p_role, p_analyst_id)
    ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, analyst_id = EXCLUDED.analyst_id;
END;
$$;

-- Only the database owner (SQL Editor / backend) may hand out roles, never the public API.
REVOKE ALL ON FUNCTION public.set_user_role(TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;

-- ============ AUDIT LOG (who changed which incident) ============
CREATE TABLE public.incident_events (
    id                BIGINT      GENERATED ALWAYS AS IDENTITY,
    incident_id       INTEGER     NOT NULL,
    changed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    changed_by        UUID,
    changed_by_email  TEXT,
    action            VARCHAR(15) NOT NULL,
    old_status        VARCHAR(12),
    new_status        VARCHAR(12),
    -- created/deleted: the whole row; updated: only the changed fields as {"field": {"old": ..., "new": ...}}
    changes           JSONB       NOT NULL,
    CONSTRAINT incident_events_pkey         PRIMARY KEY (id),
    CONSTRAINT incident_events_action_check CHECK (action IN ('created', 'updated', 'status_changed', 'deleted')),
    CONSTRAINT incident_events_changed_by_fkey
        FOREIGN KEY (changed_by) REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX idx_incident_events_incident   ON public.incident_events (incident_id, changed_at);
CREATE INDEX idx_incident_events_changed_at ON public.incident_events (changed_at DESC);

ALTER TABLE public.incident_events ENABLE ROW LEVEL SECURITY;

-- Writes one log row for every INSERT / UPDATE / DELETE on incidents
CREATE OR REPLACE FUNCTION public.log_incident_change()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    v_user_id  UUID := nullif(current_setting('app.user_id', true), '')::uuid;
    v_email    TEXT := nullif(current_setting('app.user_email', true), '');
    v_changes  JSONB;
    v_action   TEXT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.incident_events (incident_id, changed_by, changed_by_email, action, new_status, changes)
        VALUES (NEW.id, v_user_id, v_email, 'created', NEW.status, to_jsonb(NEW));
        RETURN NEW;

    ELSIF TG_OP = 'UPDATE' THEN
        -- Keep only the fields whose value really changed
        SELECT coalesce(jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value)), '{}')
          INTO v_changes
          FROM jsonb_each(to_jsonb(NEW)) n
          JOIN jsonb_each(to_jsonb(OLD)) o ON o.key = n.key
         WHERE n.value IS DISTINCT FROM o.value;

        IF v_changes = '{}' THEN
            RETURN NEW; -- nothing changed, nothing to log
        END IF;

        v_action := CASE WHEN v_changes ?& ARRAY['status'] AND (SELECT count(*) FROM jsonb_object_keys(v_changes)) = 1
                         THEN 'status_changed' ELSE 'updated' END;

        INSERT INTO public.incident_events
               (incident_id, changed_by, changed_by_email, action, old_status, new_status, changes)
        VALUES (NEW.id, v_user_id, v_email, v_action, OLD.status, NEW.status, v_changes);
        RETURN NEW;

    ELSE -- DELETE
        INSERT INTO public.incident_events (incident_id, changed_by, changed_by_email, action, old_status, changes)
        VALUES (OLD.id, v_user_id, v_email, 'deleted', OLD.status, to_jsonb(OLD));
        RETURN OLD;
    END IF;
END;
$$;

CREATE TRIGGER trg_incidents_audit
AFTER INSERT OR UPDATE OR DELETE ON public.incidents
FOR EACH ROW EXECUTE FUNCTION public.log_incident_change();

-- The log is append-only: editing or deleting an entry is refused.
-- (TRUNCATE is still possible for maintenance, e.g. seed.sql resetting sample data.)
CREATE OR REPLACE FUNCTION public.forbid_audit_change()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.changed_by IS NOT NULL AND NEW.changed_by IS NULL
       AND (to_jsonb(NEW) - 'changed_by') = (to_jsonb(OLD) - 'changed_by') THEN
        RETURN NEW;
    END IF;
    RAISE EXCEPTION 'The audit log is append-only: entries cannot be changed or deleted'
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER trg_incident_events_append_only
BEFORE UPDATE OR DELETE ON public.incident_events
FOR EACH ROW EXECUTE FUNCTION public.forbid_audit_change();

-- ============ ACCESS LOG (who gave or removed which role) ============

CREATE TABLE public.user_role_events (
    id                BIGINT      GENERATED ALWAYS AS IDENTITY,
    changed_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    changed_by        UUID,
    changed_by_email  TEXT,
    user_id           UUID        NOT NULL,  -- no foreign key on purpose: kept after the login is deleted
    user_email        TEXT,                  -- the login's email at the time
    action            VARCHAR(10) NOT NULL,
    old_role          VARCHAR(10),
    new_role          VARCHAR(10),
    old_analyst_id    INTEGER,
    new_analyst_id    INTEGER,
    CONSTRAINT user_role_events_pkey         PRIMARY KEY (id),
    CONSTRAINT user_role_events_action_check CHECK (action IN ('granted', 'changed', 'revoked')),
    CONSTRAINT user_role_events_changed_by_fkey
        FOREIGN KEY (changed_by) REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE INDEX idx_user_role_events_changed_at ON public.user_role_events (changed_at DESC);

ALTER TABLE public.user_role_events ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.log_user_role_change()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    v_user_id UUID := coalesce(NEW.user_id, OLD.user_id);
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.role IS NOT DISTINCT FROM OLD.role
                        AND NEW.analyst_id IS NOT DISTINCT FROM OLD.analyst_id THEN
        RETURN NEW; -- nothing changed, nothing to log
    END IF;

    INSERT INTO public.user_role_events
           (changed_by, changed_by_email, user_id, user_email, action,
            old_role, new_role, old_analyst_id, new_analyst_id)
    VALUES (nullif(current_setting('app.user_id', true), '')::uuid,
            nullif(current_setting('app.user_email', true), ''),
            v_user_id,
            (SELECT u.email FROM auth.users u WHERE u.id = v_user_id),
            CASE TG_OP WHEN 'INSERT' THEN 'granted' WHEN 'UPDATE' THEN 'changed' ELSE 'revoked' END,
            CASE WHEN TG_OP <> 'INSERT' THEN OLD.role END,
            CASE WHEN TG_OP <> 'DELETE' THEN NEW.role END,
            CASE WHEN TG_OP <> 'INSERT' THEN OLD.analyst_id END,
            CASE WHEN TG_OP <> 'DELETE' THEN NEW.analyst_id END);
    RETURN coalesce(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_user_roles_audit
AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.log_user_role_change();

-- Append-only, like incident_events
CREATE TRIGGER trg_user_role_events_append_only
BEFORE UPDATE OR DELETE ON public.user_role_events
FOR EACH ROW EXECUTE FUNCTION public.forbid_audit_change();

-- ============ DEADLINES (SLA by severity) ============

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

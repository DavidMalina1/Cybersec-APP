-- Fixes from the data validation audit.

-- 1. Deleting a login that appears in the audit log failed: the foreign key sets changed_by to NULL,
--    and the append-only trigger refused that update. The trigger now allows exactly that one change
--    (the email stays, so the log still says who it was); everything else stays forbidden.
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

-- 2. A client's history lost the whole line when an incident had no type (NULL || text = NULL)
CREATE OR REPLACE VIEW public.v_client_history WITH (security_invoker = true) AS
SELECT c.id AS client_id, c.name AS client, a.id AS asset_id, a.name AS asset,
       'incident'::text AS event_type, i.occurred_at AS date,
       coalesce(i.type, 'Incident') || ': ' || coalesce(i.description, '') AS details,
       i.severity, i.status,
       i.id AS incident_id, i.analyst_id
FROM public.incidents i
JOIN public.assets a  ON a.id = i.asset_id
JOIN public.clients c ON c.id = a.client_id
UNION ALL
SELECT c.id, c.name, a.id, a.name,
       'vulnerability', dv.detected_on::timestamp AT TIME ZONE 'Europe/Bucharest',
       v.cve_code || ': ' || coalesce(v.description, ''),
       'CVSS ' || v.cvss_score, dv.status,
       NULL::integer, NULL::integer
FROM public.detected_vulnerabilities dv
JOIN public.assets a          ON a.id = dv.asset_id
JOIN public.clients c         ON c.id = a.client_id
JOIN public.vulnerabilities v ON v.id = dv.vulnerability_id;

-- 3. set_incident_status(id, NULL) slipped past the status check (NULL NOT IN (...) is NULL)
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

-- 4. Unique regardless of capitals: a client's tax ID (ro123 = RO123) and email
ALTER TABLE public.clients DROP CONSTRAINT clients_tax_id_key;
CREATE UNIQUE INDEX clients_tax_id_key ON public.clients (upper(tax_id));
ALTER TABLE public.clients DROP CONSTRAINT clients_email_key;
CREATE UNIQUE INDEX clients_email_key ON public.clients (lower(email));

-- 5. Rules the database did not have yet (the API already checks them)
ALTER TABLE public.clients         ADD CONSTRAINT clients_name_check     CHECK (trim(name) <> '');
ALTER TABLE public.analysts        ADD CONSTRAINT analysts_name_check    CHECK (trim(first_name) <> '' AND trim(last_name) <> '');
ALTER TABLE public.assets          ADD CONSTRAINT assets_name_check      CHECK (trim(name) <> '');
-- one machine's address, not a whole subnet (192.168.1.0/24)
ALTER TABLE public.assets          ADD CONSTRAINT assets_ip_address_check
    CHECK (masklen(ip_address) = CASE family(ip_address) WHEN 4 THEN 32 ELSE 128 END);
ALTER TABLE public.vulnerabilities ADD CONSTRAINT vulnerabilities_cve_code_check CHECK (cve_code ~ '^CVE-[0-9]{4}-[0-9]{4,}$');
-- an admin is not tied to an analyst record
ALTER TABLE public.user_roles      ADD CONSTRAINT user_roles_admin_check CHECK (role <> 'admin' OR analyst_id IS NULL);

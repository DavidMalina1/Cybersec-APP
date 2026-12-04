-- Hardening of the database functions:
--  * search_clients / search_assets_by_ip: the user's % and _ are matched literally (escape_like),
--    so typing "_" no longer matches every client;
--  * "does not exist" errors are raised with ERRCODE no_data_found (P0002), so the API answers 404
--    from the error code instead of reading the message text. Other errors stay P0001 (400).

CREATE OR REPLACE FUNCTION public.escape_like(p_text TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT replace(replace(replace(p_text, '\', '\\'), '%', '\%'), '_', '\_');
$$;

CREATE OR REPLACE FUNCTION public.search_clients(p_text TEXT)
RETURNS SETOF public.clients LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT * FROM public.clients
    WHERE lower(name) LIKE '%' || public.escape_like(lower(p_text)) || '%' ESCAPE '\'
       OR upper(tax_id) = upper(p_text)
    ORDER BY name;
$$;

CREATE OR REPLACE FUNCTION public.search_assets_by_ip(p_ip TEXT)
RETURNS TABLE (id INTEGER, name VARCHAR, type VARCHAR, ip_address VARCHAR,
               operating_system VARCHAR, client_id INTEGER, client VARCHAR)
LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT a.id, a.name, a.type, a.ip_address, a.operating_system, a.client_id, c.name
    FROM public.assets a
    JOIN public.clients c ON c.id = a.client_id
    WHERE a.ip_address LIKE public.escape_like(p_ip) || '%' ESCAPE '\'
    ORDER BY a.ip_address;
$$;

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

CREATE OR REPLACE FUNCTION public.set_incident_status(p_incident_id INTEGER, p_status TEXT)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF p_status NOT IN ('open', 'in progress', 'resolved') THEN
        RAISE EXCEPTION 'Invalid status: %. Allowed values: open, in progress, resolved', p_status;
    END IF;

    UPDATE public.incidents SET status = p_status WHERE id = p_incident_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Incident with id % does not exist', p_incident_id USING ERRCODE = 'no_data_found';
    END IF;
END;
$$;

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

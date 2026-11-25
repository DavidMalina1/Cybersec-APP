

BEGIN;

DROP VIEW IF EXISTS public.v_risc_clienti;
DROP VIEW IF EXISTS public.v_istoric_client;
DROP FUNCTION IF EXISTS public.incidente_analist(INTEGER);
DROP VIEW IF EXISTS public.v_incidente_deschise;
DROP VIEW IF EXISTS public.v_raport_lunar;
DROP FUNCTION IF EXISTS public.scor_risc_client(INTEGER);
DROP FUNCTION IF EXISTS public.cauta_client(TEXT);
DROP FUNCTION IF EXISTS public.cauta_activ_ip(TEXT);
DROP FUNCTION IF EXISTS public.schimba_status_incident(INTEGER, TEXT);
DROP FUNCTION IF EXISTS public.marcheaza_remediata(INTEGER, INTEGER);

ALTER TABLE public.incident                  DROP CONSTRAINT incident_gravitate_check;
ALTER TABLE public.incident                  DROP CONSTRAINT incident_status_check;
ALTER TABLE public.vulnerabilitate_detectata DROP CONSTRAINT vulnerabilitate_detectata_status_check;
ALTER TABLE public.vulnerabilitate           DROP CONSTRAINT vulnerabilitate_scor_cvss_check;

ALTER TABLE public.client                    RENAME TO clients;
ALTER TABLE public.analist                   RENAME TO analysts;
ALTER TABLE public.vulnerabilitate           RENAME TO vulnerabilities;
ALTER TABLE public.activ                     RENAME TO assets;
ALTER TABLE public.incident                  RENAME TO incidents;
ALTER TABLE public.vulnerabilitate_detectata RENAME TO detected_vulnerabilities;

ALTER TABLE public.clients RENAME COLUMN denumire TO name;
ALTER TABLE public.clients RENAME COLUMN cui      TO tax_id;
ALTER TABLE public.clients RENAME COLUMN telefon  TO phone;

ALTER TABLE public.analysts RENAME COLUMN nume         TO last_name;
ALTER TABLE public.analysts RENAME COLUMN prenume      TO first_name;
ALTER TABLE public.analysts RENAME COLUMN specializare TO specialization;

ALTER TABLE public.vulnerabilities RENAME COLUMN cod_cve   TO cve_code;
ALTER TABLE public.vulnerabilities RENAME COLUMN denumire  TO description;
ALTER TABLE public.vulnerabilities RENAME COLUMN scor_cvss TO cvss_score;

ALTER TABLE public.assets RENAME COLUMN denumire       TO name;
ALTER TABLE public.assets RENAME COLUMN tip            TO type;
ALTER TABLE public.assets RENAME COLUMN adresa_ip      TO ip_address;
ALTER TABLE public.assets RENAME COLUMN sistem_operare TO operating_system;
ALTER TABLE public.assets RENAME COLUMN id_client      TO client_id;

ALTER TABLE public.incidents RENAME COLUMN data_ora   TO occurred_at;
ALTER TABLE public.incidents RENAME COLUMN tip        TO type;
ALTER TABLE public.incidents RENAME COLUMN descriere  TO description;
ALTER TABLE public.incidents RENAME COLUMN gravitate  TO severity;
ALTER TABLE public.incidents RENAME COLUMN id_activ   TO asset_id;
ALTER TABLE public.incidents RENAME COLUMN id_analist TO analyst_id;

ALTER TABLE public.detected_vulnerabilities RENAME COLUMN id_activ           TO asset_id;
ALTER TABLE public.detected_vulnerabilities RENAME COLUMN id_vulnerabilitate TO vulnerability_id;
ALTER TABLE public.detected_vulnerabilities RENAME COLUMN data_detectarii    TO detected_on;

ALTER TABLE public.incidents ALTER COLUMN severity TYPE VARCHAR(10);
ALTER TABLE public.incidents ALTER COLUMN status   TYPE VARCHAR(12);
UPDATE public.incidents SET severity = CASE severity
    WHEN 'scăzută' THEN 'low' WHEN 'medie' THEN 'medium'
    WHEN 'ridicată' THEN 'high' WHEN 'critică' THEN 'critical' ELSE severity END;
UPDATE public.incidents SET status = CASE status
    WHEN 'deschis' THEN 'open' WHEN 'în lucru' THEN 'in progress'
    WHEN 'rezolvat' THEN 'resolved' ELSE status END;
UPDATE public.incidents SET type = CASE type
    WHEN 'acces neautorizat' THEN 'unauthorized access' WHEN 'scurgere date' THEN 'data leak'
    WHEN 'altul' THEN 'other' ELSE type END;

UPDATE public.detected_vulnerabilities SET status = CASE status
    WHEN 'neremediată' THEN 'open' WHEN 'remediată' THEN 'remediated' ELSE status END;

UPDATE public.assets SET type = CASE type
    WHEN 'stație' THEN 'workstation' WHEN 'site web' THEN 'website' WHEN 'altul' THEN 'other' ELSE type END;

UPDATE public.incidents i SET description = t.en
FROM (VALUES
    ('Email fals de la „bancă” deschis de angajat',     'Fake "bank" email opened by an employee'),
    ('Troian detectat de antivirus',                     'Trojan detected by the antivirus'),
    ('Trafic anormal, site indisponibil 40 min',         'Abnormal traffic, website down for 40 min'),
    ('Campanie de phishing către recepție',              'Phishing campaign targeting the reception desk'),
    ('Încercări repetate de login pe RDP',               'Repeated RDP login attempts'),
    ('Fișiere criptate pe serverul ERP',                 'Files encrypted on the ERP server'),
    ('Script miner de criptomonede',                     'Cryptocurrency mining script'),
    ('Link malițios trimis pe WhatsApp angajaților',     'Malicious link sent to employees on WhatsApp'),
    ('Atac asupra magazinului online în timpul ofertei', 'Attack on the online store during a sale'),
    ('Bază de date expusă public',                       'Database exposed to the public internet'),
    ('Login din altă țară pe contul de admin',           'Admin account login from another country'),
    ('Atașament infectat descărcat',                     'Infected attachment downloaded'),
    ('Pagină falsă de autentificare Microsoft 365',      'Fake Microsoft 365 login page'),
    ('Trafic suspect către router',                      'Suspicious traffic to the router')
) AS t(ro, en)
WHERE i.description = t.ro;

UPDATE public.assets a SET name = t.en
FROM (VALUES
    ('Server baze de date',    'Database server'),
    ('Laptop contabilitate',   'Accounting laptop'),
    ('Site web Alfa',          'Alfa website'),
    ('Server ERP',             'ERP server'),
    ('Router sediu',           'Office router'),
    ('Stație depozit',         'Warehouse workstation'),
    ('Server dosare medicale', 'Medical records server'),
    ('Firewall clinică',       'Clinic firewall'),
    ('Server casa de marcat',  'Point-of-sale server'),
    ('Magazin online',         'Online store')
) AS t(ro, en)
WHERE a.name = t.ro;

UPDATE public.vulnerabilities v SET description = t.en
FROM (VALUES
    ('Log4Shell - execuție de cod în Apache Log4j',  'Log4Shell - remote code execution in Apache Log4j'),
    ('BlueKeep - execuție de cod prin RDP',          'BlueKeep - remote code execution via RDP'),
    ('Heartbleed - scurgere de memorie OpenSSL',     'Heartbleed - OpenSSL memory leak'),
    ('Terrapin - slăbire a conexiunilor SSH',        'Terrapin - SSH connection downgrade'),
    ('Injecție de comenzi în PAN-OS GlobalProtect',  'Command injection in PAN-OS GlobalProtect')
) AS t(ro, en)
WHERE v.description = t.ro;

ALTER TABLE public.incidents ALTER COLUMN status SET DEFAULT 'open';
ALTER TABLE public.detected_vulnerabilities ALTER COLUMN status SET DEFAULT 'open';
ALTER TABLE public.incidents ADD CONSTRAINT incidents_severity_check
    CHECK (severity IN ('low', 'medium', 'high', 'critical'));
ALTER TABLE public.incidents ADD CONSTRAINT incidents_status_check
    CHECK (status IN ('open', 'in progress', 'resolved'));
ALTER TABLE public.detected_vulnerabilities ADD CONSTRAINT detected_vulnerabilities_status_check
    CHECK (status IN ('open', 'remediated'));
ALTER TABLE public.vulnerabilities ADD CONSTRAINT vulnerabilities_cvss_score_check
    CHECK (cvss_score BETWEEN 0 AND 10);

ALTER TABLE public.clients RENAME CONSTRAINT client_pkey      TO clients_pkey;
ALTER TABLE public.clients RENAME CONSTRAINT client_cui_key   TO clients_tax_id_key;
ALTER TABLE public.clients RENAME CONSTRAINT client_email_key TO clients_email_key;
ALTER TABLE public.analysts RENAME CONSTRAINT analist_pkey      TO analysts_pkey;
ALTER TABLE public.analysts RENAME CONSTRAINT analist_email_key TO analysts_email_key;
ALTER TABLE public.vulnerabilities RENAME CONSTRAINT vulnerabilitate_pkey        TO vulnerabilities_pkey;
ALTER TABLE public.vulnerabilities RENAME CONSTRAINT vulnerabilitate_cod_cve_key TO vulnerabilities_cve_code_key;
ALTER TABLE public.assets RENAME CONSTRAINT activ_pkey            TO assets_pkey;
ALTER TABLE public.assets RENAME CONSTRAINT activ_id_client_fkey  TO assets_client_id_fkey;
ALTER TABLE public.incidents RENAME CONSTRAINT incident_pkey             TO incidents_pkey;
ALTER TABLE public.incidents RENAME CONSTRAINT incident_id_activ_fkey    TO incidents_asset_id_fkey;
ALTER TABLE public.incidents RENAME CONSTRAINT incident_id_analist_fkey  TO incidents_analyst_id_fkey;
ALTER TABLE public.detected_vulnerabilities RENAME CONSTRAINT vulnerabilitate_detectata_pkey                     TO detected_vulnerabilities_pkey;
ALTER TABLE public.detected_vulnerabilities RENAME CONSTRAINT vulnerabilitate_detectata_id_activ_fkey           TO detected_vulnerabilities_asset_id_fkey;
ALTER TABLE public.detected_vulnerabilities RENAME CONSTRAINT vulnerabilitate_detectata_id_vulnerabilitate_fkey TO detected_vulnerabilities_vulnerability_id_fkey;

ALTER INDEX public.idx_client_denumire_lower RENAME TO idx_clients_name_lower;
ALTER INDEX public.idx_activ_client          RENAME TO idx_assets_client;
ALTER INDEX public.idx_activ_ip              RENAME TO idx_assets_ip;
ALTER INDEX public.idx_incident_activ        RENAME TO idx_incidents_asset;
ALTER INDEX public.idx_incident_analist      RENAME TO idx_incidents_analyst;
ALTER INDEX public.idx_incident_status       RENAME TO idx_incidents_status;
ALTER INDEX public.idx_incident_data         RENAME TO idx_incidents_occurred_at;
ALTER INDEX public.idx_vd_vulnerabilitate    RENAME TO idx_detected_vulnerability;

ALTER SEQUENCE public.client_id_seq          RENAME TO clients_id_seq;
ALTER SEQUENCE public.analist_id_seq         RENAME TO analysts_id_seq;
ALTER SEQUENCE public.vulnerabilitate_id_seq RENAME TO vulnerabilities_id_seq;
ALTER SEQUENCE public.activ_id_seq           RENAME TO assets_id_seq;
ALTER SEQUENCE public.incident_id_seq        RENAME TO incidents_id_seq;


CREATE OR REPLACE FUNCTION public.client_risk_score(p_client_id INTEGER)
RETURNS NUMERIC LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
    v_score NUMERIC := 0;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.clients WHERE id = p_client_id) THEN
        RAISE EXCEPTION 'Client with id % does not exist', p_client_id;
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

CREATE OR REPLACE FUNCTION public.search_clients(p_text TEXT)
RETURNS SETOF public.clients LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT * FROM public.clients
    WHERE lower(name) LIKE '%' || lower(p_text) || '%'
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
    WHERE a.ip_address LIKE p_ip || '%'
    ORDER BY a.ip_address;
$$;

CREATE OR REPLACE FUNCTION public.set_incident_status(p_incident_id INTEGER, p_status TEXT)
RETURNS VOID LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF p_status NOT IN ('open', 'in progress', 'resolved') THEN
        RAISE EXCEPTION 'Invalid status: %. Allowed values: open, in progress, resolved', p_status;
    END IF;

    UPDATE public.incidents SET status = p_status WHERE id = p_incident_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Incident with id % does not exist', p_incident_id;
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
                        p_vulnerability_id, p_asset_id;
    END IF;
END;
$$;


CREATE OR REPLACE VIEW public.v_monthly_report WITH (security_invoker = true) AS
SELECT to_char(date_trunc('month', i.occurred_at), 'YYYY-MM')   AS month,
       count(*)                                                AS total,
       count(*) FILTER (WHERE i.severity = 'low')              AS low,
       count(*) FILTER (WHERE i.severity = 'medium')           AS medium,
       count(*) FILTER (WHERE i.severity = 'high')             AS high,
       count(*) FILTER (WHERE i.severity = 'critical')         AS critical
FROM public.incidents i
GROUP BY date_trunc('month', i.occurred_at)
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
       'vulnerability', dv.detected_on::timestamp,
       v.cve_code || ': ' || coalesce(v.description, ''),
       'CVSS ' || v.cvss_score, dv.status
FROM public.detected_vulnerabilities dv
JOIN public.assets a          ON a.id = dv.asset_id
JOIN public.clients c         ON c.id = a.client_id
JOIN public.vulnerabilities v ON v.id = dv.vulnerability_id;

CREATE OR REPLACE VIEW public.v_client_risk WITH (security_invoker = true) AS
SELECT c.id, c.name, c.tax_id,
       (SELECT count(*) FROM public.assets a WHERE a.client_id = c.id) AS asset_count,
       (SELECT count(*) FROM public.detected_vulnerabilities dv
          JOIN public.assets a ON a.id = dv.asset_id
         WHERE a.client_id = c.id AND dv.status = 'open')            AS open_vulnerabilities,
       public.client_risk_score(c.id)                                 AS risk_score
FROM public.clients c;

COMMIT;

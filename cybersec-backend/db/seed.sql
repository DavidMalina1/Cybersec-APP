-- Test data. WARNING: the first statement empties every table.
-- Note: TRUNCATE ... CASCADE also empties user_roles (it references analysts). Re-run set_user_role afterwards.
-- It also clears the audit log and the access log; the inserts below are logged again as 'created' (with no user).
TRUNCATE clients, analysts, vulnerabilities, assets, incidents, detected_vulnerabilities, incident_events,
         user_role_events
RESTART IDENTITY CASCADE;

INSERT INTO clients (name, tax_id, phone, email) VALUES
('Firma Alfa SRL',     'RO12345678', '+40722000111', 'contact@alfa.ro'),
('Beta Logistic SA',   'RO23456789', '+40733000222', 'it@betalogistic.ro'),
('Clinica Gamma SRL',  'RO34567890', '+40744000333', 'office@clinicagamma.ro'),
('Delta Retail SRL',   'RO45678901', '+40755000444', 'admin@deltaretail.ro');

INSERT INTO analysts (last_name, first_name, email, specialization) VALUES
('Popescu', 'Andrei', 'andrei.popescu@cybersec.ro', 'SOC'),
('Ionescu', 'Maria',  'maria.ionescu@cybersec.ro',  'Pentest'),
('Pop',     'Radu',   'radu.pop@cybersec.ro',       'Forensics');

INSERT INTO vulnerabilities (cve_code, description, cvss_score) VALUES
('CVE-2021-44228', 'Log4Shell - remote code execution in Apache Log4j', 10.0),
('CVE-2019-0708',  'BlueKeep - remote code execution via RDP',           9.8),
('CVE-2021-34527', 'PrintNightmare - Windows Print Spooler',             8.8),
('CVE-2017-0144',  'EternalBlue - Windows SMBv1',                        8.1),
('CVE-2014-0160',  'Heartbleed - OpenSSL memory leak',                   7.5),
('CVE-2023-48795', 'Terrapin - SSH connection downgrade',                5.9),
('CVE-2024-3400',  'Command injection in PAN-OS GlobalProtect',         10.0);

INSERT INTO assets (name, type, ip_address, operating_system, client_id) VALUES
('Database server',        'server',      '10.0.0.10',    'Ubuntu 22.04',        1),
('Accounting laptop',      'workstation', '10.0.0.51',    'Windows 10',          1),
('Alfa website',           'website',     '185.12.40.7',  'Debian 12',           1),
('ERP server',             'server',      '192.168.1.5',  'Windows Server 2019', 2),
('Office router',          'router',      '192.168.1.1',  'RouterOS 7',          2),
('Warehouse workstation',  'workstation', '192.168.1.80', 'Windows 11',          2),
('Medical records server', 'server',      '172.16.0.20',  'Windows Server 2016', 3),
('Clinic firewall',        'firewall',    '172.16.0.1',   'PAN-OS 11',           3),
('Point-of-sale server',   'server',      '10.10.0.2',    'Windows Server 2022', 4),
('Online store',           'website',     '91.200.15.33', 'Ubuntu 20.04',        4);

-- Times are Romanian local time (the database stores the exact moment)
INSERT INTO incidents (occurred_at, type, description, severity, status, asset_id, analyst_id) VALUES
('2026-07-04 09:15 Europe/Bucharest', 'phishing',            'Fake "bank" email opened by an employee',        'medium',   'resolved',    2, 1),
('2026-07-18 22:40 Europe/Bucharest', 'malware',             'Trojan detected by the antivirus',               'high',     'resolved',    6, 3),
('2026-08-02 03:10 Europe/Bucharest', 'DDoS',                'Abnormal traffic, website down for 40 min',      'high',     'resolved',    3, 1),
('2026-08-15 11:00 Europe/Bucharest', 'phishing',            'Phishing campaign targeting the reception desk', 'low',      'resolved',    7, 1),
('2026-08-27 14:30 Europe/Bucharest', 'unauthorized access', 'Repeated RDP login attempts',                    'medium',   'resolved',    4, 2),
('2026-09-05 02:05 Europe/Bucharest', 'ransomware',          'Files encrypted on the ERP server',              'critical', 'resolved',    4, 3),
('2026-09-19 16:45 Europe/Bucharest', 'malware',             'Cryptocurrency mining script',                   'medium',   'resolved',    1, 3),
('2026-10-01 08:20 Europe/Bucharest', 'phishing',            'Malicious link sent to employees on WhatsApp',   'low',      'resolved',    9, 1),
('2026-10-12 23:55 Europe/Bucharest', 'DDoS',                'Attack on the online store during a sale',       'high',     'resolved',   10, 1),
('2026-10-24 10:10 Europe/Bucharest', 'data leak',           'Database exposed to the public internet',        'critical', 'in progress', 7, 2),
('2026-11-02 07:30 Europe/Bucharest', 'unauthorized access', 'Admin account login from another country',       'high',     'in progress', 8, 2),
('2026-11-05 13:00 Europe/Bucharest', 'malware',             'Infected attachment downloaded',                 'medium',   'open',        2, 1),
('2026-11-07 19:20 Europe/Bucharest', 'phishing',            'Fake Microsoft 365 login page',                  'medium',   'open',        6, 1),
('2026-11-08 04:45 Europe/Bucharest', 'DDoS',                'Suspicious traffic to the router',               'low',      'open',        5, NULL);

INSERT INTO detected_vulnerabilities (asset_id, vulnerability_id, detected_on, status) VALUES
(1, 1, '2026-08-10', 'remediated'),
(1, 6, '2026-10-15', 'open'),
(2, 3, '2026-09-01', 'open'),
(3, 5, '2026-07-20', 'remediated'),
(4, 4, '2026-08-28', 'remediated'),
(4, 2, '2026-10-03', 'open'),
(6, 3, '2026-10-03', 'open'),
(7, 2, '2026-09-22', 'open'),
(7, 4, '2026-09-22', 'open'),
(8, 7, '2026-11-01', 'open'),
(9, 6, '2026-10-20', 'remediated'),
(10, 1, '2026-10-13', 'open');

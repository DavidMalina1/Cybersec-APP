# CyberSecurity APP

[![CI](https://github.com/DavidMalina1/Cybersec-APP/actions/workflows/ci.yml/badge.svg)](https://github.com/DavidMalina1/Cybersec-APP/actions/workflows/ci.yml)

A full-stack web application for a company that monitors the cybersecurity of its client businesses.
It tracks each client's **IT assets**, the **vulnerabilities (CVEs)** found on them by scans, and the
**security incidents** that hit them, and ranks clients by how exposed they are.

**React 19 + TypeScript** frontend · **Express 5** REST API · **PostgreSQL** on **Supabase**

---

## Features

- **Clients, assets, analysts and a CVE catalog**: create, edit, delete, with validation on both sides
- **Checked contact details**: emails must have a real domain (`gmail.con` is refused); a client's phone number
  is entered with a country menu (prefix) and checked for that country
- **CVE import from the NVD**: type a CVE code and its CVSS score and description are fetched from NIST's
  National Vulnerability Database
- **Scan results**: record which CVEs were found on an asset, then mark them as remediated
- **Incidents**: report phishing, malware, ransomware, DDoS, data leaks…, set the severity, assign an
  analyst and move them through `open → in progress → resolved`; admins assign, reassign and delete them
  right in the table
- **Dashboard**: incidents per month by severity (chart), unresolved incidents, and a
  **risk ranking** of clients (sum of the CVSS scores of their open vulnerabilities)
- **Client history**: every incident and vulnerability on a client's assets, in one timeline
- **Search**: clients by name (admins also by tax ID), assets by the start of their IP address or by a whole subnet
  (`192.168.1.0/24`)
- **Deadlines (SLA)**: every incident must be resolved within a time set by its severity (critical 4 h,
  high 24 h, medium 3 days, low 7 days); overdue ones are flagged everywhere
- **My work**: an analyst's dashboard shows their own counts (open, overdue, due in 24 h, resolved in
  30 days) and their incidents, the most urgent first; a **team workload** table (admins only) shows everyone's
- **"My incidents"**: the open incidents assigned to each analyst
- **Audit log**: the full history of every incident (who changed what, and when), plus an admin **Activity** page
- **Export**: every list and report to CSV (safe to open in Excel); a client's page prints as a security
  report (*Print / Save as PDF*)
- **User management** (admins): give a login a role, change it or remove access, with an access log

## Security

As a security product, the app protects its own data:

| Layer | Protection |
|---|---|
| Login | Supabase Auth (email + password); public sign-up is disabled, accounts are created by an admin |
| API | Every route checks the Supabase access token's signature (ES256, public JWKS), issuer and audience |
| Roles | **admin** manages everything; **analyst** works on a need-to-know basis: their own and unassigned incidents only, no client contact details, no colleagues' emails, no risk scores or reports. Enforced in the API; the UI hides what the role cannot do |
| Database | Row Level Security on every table, so the public Supabase API sees nothing; only the backend reads data |
| Connection | TLS to Postgres with the server certificate verified against Supabase's root CA |
| Browser | CORS restricted to the frontend's address; security headers (helmet) |
| Abuse | Rate limits: requests per IP, and changes per logged-in user; request bodies capped at 100 kB |
| Audit | Every incident change and every role change logged by a database trigger with the user who made it; both logs are append-only, and keep the email of a deleted login |
| Input | Zod validation mirroring the database constraints; all SQL parameterized; search input escaped for `LIKE` |

## Tech stack

| | |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, React Router, Recharts, Supabase JS (login only) |
| **Backend** | Node.js, Express 5, TypeScript, Zod, node-postgres, jose (JWT verification) |
| **Database** | PostgreSQL 17 on Supabase: constraints, indexes, PL/pgSQL functions, views, RLS |
| **Testing** | Vitest + Supertest against a throwaway PostgreSQL 17; GitHub Actions CI |

## Architecture

```
 Browser (React, :5173)
   │  1. log in ───────────────────────────►  Supabase Auth
   │  ◄─────────────── access token (JWT) ──
   │
   │  2. /api/... + Authorization: Bearer <token>
   ▼
 Express API (:3000) ── checks token + role ──►  PostgreSQL (Supabase)
                        (TLS, verified CA)       tables · functions · views
```

The frontend never reads the database directly: the publishable Supabase key is used only to log in,
and Row Level Security blocks it from every table.

## Data model

```
clients ──< assets ──< incidents >── analysts ──── user_roles ──── auth.users
                          ┆
                          └┄┄ incident_events (audit log, written by a trigger)
               │
               └──< detected_vulnerabilities >── vulnerabilities (CVE catalog)
```

- **Procedural part (PL/pgSQL):** `client_risk_score`, `set_incident_status`, `mark_remediated`,
  `search_clients`, `search_assets_by_ip`, `analyst_incidents`, `set_user_role`
- **Triggers:** `trg_incidents_audit` (writes the audit log), `trg_incident_events_append_only` (protects it)
- **Deadlines:** `incident_sla(severity)`, `incident_due_at(occurred_at, severity)`
- **Views:** `v_monthly_report`, `v_open_incidents`, `v_client_history`, `v_client_risk`
- **Types:** IP addresses are `INET` (validated, sorted numerically, subnet search with a GiST index);
  incident times are `TIMESTAMPTZ` (exact moments; reports group them by Romanian months)

## Getting started

You need **Node.js 22** (or 20.19+) and a free **Supabase** project.

### 1. Database

In Supabase → **SQL Editor**, run:

1. [`cybersec-backend/db/schema.sql`](cybersec-backend/db/schema.sql): tables, indexes, functions, views, roles
2. [`cybersec-backend/db/seed.sql`](cybersec-backend/db/seed.sql): sample data (optional; it empties the tables first)

Then in **Authentication**:

- **Sign In / Providers** → turn off *Allow new users to sign up*
- **Users** → **Add user** for yourself, and make yourself an admin in the SQL Editor:
  ```sql
  SELECT set_user_role('you@example.com', 'admin');
  ```

### 2. Backend

```bash
cd cybersec-backend
npm install
cp .env.example .env    # fill in DATABASE_URL and SUPABASE_URL
npm run dev             # http://localhost:3000/api/health
```

Download Supabase's CA certificate (**Project Settings → Database → SSL Configuration**) and save it as
`cybersec-backend/certs/supabase-ca.crt` if it is not there already.

### 3. Frontend

```bash
cd cybersec-frontend
npm install
cp .env.example .env.local   # fill in the Supabase URL and publishable key
npm run dev                  # http://localhost:5173
```

Open <http://localhost:5173> and log in.

## Roles

| | admin | analyst |
|---|:-:|:-:|
| Clients, assets, CVE catalog, scan results | ✓ | ✓ (clients by name only) |
| Clients' contact details (tax ID, phone, email) | ✓ | – |
| Incidents | all | their own + unassigned |
| Colleagues' email addresses (team list, incident history) | ✓ | – ("a colleague") |
| Risk scores, monthly report, team workload, activity log | ✓ | – |
| Report incidents, record scan results, mark remediated | ✓ | ✓ (incidents for themselves or unassigned) |
| Change an incident's details or status | any | only their own |
| Manage clients, assets, analysts, CVEs; delete records | ✓ | – |
| Manage users and their roles | ✓ | – |

Create the login in Supabase (*Authentication → Users*), then give it a role on the app's **Users** page.
An admin cannot change their own role, so nobody locks themselves out. The very first admin is set in SQL:

```sql
SELECT set_user_role('you@example.com', 'admin');
```

A login without a role can sign in but sees a "No access yet" page.

## Tests

202 automated API tests cover login (expired, forged and wrong-audience tokens), roles, the audit log,
rate limits and security headers, what analysts may not see, email and phone validation, error codes, search,
pagination, time zones, user management, the NVD import (against a fake NVD), deadlines and workload, the risk
score and the reports. They start their own throwaway PostgreSQL, so they never touch the real database:

```bash
cd cybersec-backend
npm test
```

The frontend has unit tests for the CSV export, the deadline labels, phone numbers and email typos (`cd cybersec-frontend && npm test`).

GitHub Actions runs both test suites, plus type-checking, linting and both builds, on every push.

## Deploy (Render)

The app runs online as **one web service** on [Render](https://render.com): the backend serves the API
under `/api` and the built frontend at every other address. The database and logins stay on Supabase.
Everything is described in [`render.yaml`](render.yaml); Render redeploys on every push to `main`.

1. Create a Render account and connect your GitHub account.
2. **New → Blueprint** → choose this repository. Render reads `render.yaml` and asks for:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | **secret**: Supabase → Connect → Session pooler URI, with the database password |
   | `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `VITE_SUPABASE_URL` | the same URL (built into the frontend) |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase → Project Settings → API keys → publishable key (public by design) |
   | `FRONTEND_URL` | the service's address, e.g. `https://cybersec-app.onrender.com` (fill in after the first deploy if you don't know it yet) |
   | `NVD_API_KEY` | optional; leave empty |

3. **Apply**. The first build takes a few minutes; then open the address Render shows and log in.
   `/api/health` answers `{"status":"ok","database":"connected"}` when the database connection works.

Notes:

- **Free plan:** the service sleeps after 15 minutes without visitors; the next visit waits about a
  minute. The *Starter* plan stays awake. Supabase's free plan pauses a project after a week without use.
- **Security in production:** HTTPS (Render), HSTS, a Content Security Policy that lets the page talk only to
  this site and Supabase, `TRUST_PROXY=1` so rate limits see the visitor's IP, and the database connection
  still verified against Supabase's CA (`cybersec-backend/certs/`).
- **Database changes** are not applied by a deploy: run new files from `cybersec-backend/db/migrations/`
  in the Supabase SQL Editor first.
- **Try the production build locally:** `npm run build` in both folders, then in `cybersec-backend`
  start it with `SERVE_FRONTEND=true` (`$env:SERVE_FRONTEND="true"; npm start` in PowerShell) and open
  <http://localhost:3000>.

## Project structure

```
cybersec-backend/     Express API: routes, validation, auth, database access
  db/                 schema.sql, seed.sql, migrations/
  test/               API tests (Vitest + Supertest)
  certs/              Supabase root CA (public)
cybersec-frontend/    React app: pages, components, API client, auth
render.yaml           deployment: one Render web service for both
.github/workflows/    CI: type-check, lint, test, build
```

More detail, including every API endpoint and error code:

- [Backend README](cybersec-backend/README.md)
- [Frontend README](cybersec-frontend/README.md)

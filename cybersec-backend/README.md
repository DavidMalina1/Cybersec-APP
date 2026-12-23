# CyberSecurity APP – Backend

REST API for the application that manages the cybersecurity of client companies.
**Node.js + TypeScript + Express 5**, connected to the PostgreSQL database in Supabase.

## Getting started

You need **Node.js 20+** ([nodejs.org](https://nodejs.org)).

1. Install the dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env`.
3. In Supabase, click **Connect** (top of the *CyberSecurity APP* project) → **Session pooler** → copy the URI.
   Put it in `DATABASE_URL` in `.env` and replace `[YOUR-PASSWORD]` with the database password
   (reset it in *Project Settings → Database* if you forgot it).
   Also set `SUPABASE_URL` (*Project Settings → API → Project URL*) and `FRONTEND_URL`.
4. In Supabase, open *Project Settings → Database → SSL Configuration* → **Download certificate**
   and save it as `certs/supabase-ca.crt`. The backend uses it to check that it is really talking to Supabase.
5. Start the server in development mode (it restarts on every change):
   ```bash
   npm run dev
   ```
6. Open <http://localhost:3000/api/health> in the browser. You should see `{"status":"ok","database":"connected"}`.

For production: `npm run build`, then `npm start`. With `SERVE_FRONTEND=true` the server also serves the
built frontend (`../cybersec-frontend/dist`, or `FRONTEND_DIST`), so the whole app runs at one address;
that is how it is deployed (see the root README, *Deploy*).

> `.env` contains the database password. Never push it to GitHub (it is already in `.gitignore`).

## Tests

```bash
npm test            # run the tests once
npm run test:watch  # re-run on every change
npm run typecheck   # type-check src/ and test/
```

The tests **never touch the Supabase database**. Before they start, `test/global-setup.ts`:

1. starts a throwaway **PostgreSQL 17** (the `embedded-postgres` package; the first run downloads it),
   loads `db/schema.sql` with a small stub for Supabase's `auth.users`, and deletes it all afterwards;
2. starts a fake Supabase Auth that publishes a test public key, so tests sign real ES256 tokens and the
   API checks them exactly as in production.

Every test file resets the data to `db/seed.sql` (and refuses to run on any database except the local
test one).

| File | What it checks |
|---|---|
| `test/auth.test.ts` | missing / expired / forged / wrong-audience / wrong-issuer tokens, `/api/me`, users without a role, CORS |
| `test/roles.test.ts` | what admins and analysts may change, incl. "only incidents assigned to you" |
| `test/api.test.ts` | validation and error codes, search, risk score, remediation, reports, client history |
| `test/hardening.test.ts` | security headers, invalid / oversized bodies, rate limits, literal search, function error codes |
| `test/schema.test.ts` | INET addresses and subnet search, TIMESTAMPTZ times and Romanian months, pagination, the risk view |
| `test/users.test.ts` | user management: admin only, give / change / remove roles, no self lock-out, the access log |
| `test/nvd.test.ts` | NVD import against a fake NVD: score choice, long descriptions, unknown / unscored / rejected CVEs, NVD rate limit and outages |
| `test/workload.test.ts` | deadlines by severity, overdue, my work, team workload |
| `test/frontend.test.ts` | production mode: serving the built frontend, caching, CSP, /api untouched |
| `test/confidential.test.ts` | what analysts may not see: client contacts, colleagues' emails, others' incidents, reports |
| `test/validation.test.ts` | analyst and client emails (required, valid, domain exists, unique), phone numbers by country, dates, IP search with client filter |
| `test/report-fixes.test.ts` | odd input (huge IDs, NUL characters), empty optional fields, CVE format, deleting a login that is in the audit log |
| `test/invalid-input.test.ts` | broken requests, impossible dates and CVE codes, invisible names, text after a phone number, one's own role |
| `test/audit.test.ts` | who/what/when is logged, unchanged edits and failed writes leave no trace, append-only, no user leaking between requests |

The same checks run on GitHub for every push (`.github/workflows/ci.yml`).

## Structure

```
src/
  server.ts          starts the server
  app.ts             configures Express and mounts the routes
  db.ts              the Postgres connection (pool)
  auth.ts            checks the Supabase login token on every request
  crud.ts            INSERT / UPDATE / DELETE helpers
  incidentSql.ts     the SELECT and deadline shared by the routes that read incidents
  schemas.ts         validation of incoming data (Zod)
  errors.ts          turns errors into HTTP responses
  email.ts           checks that an email's domain exists (DNS)
  nvd.ts             looks up a CVE in the NVD
  rateLimit.ts       request limits per IP and per user
  routes/            one file per resource
certs/
  supabase-ca.crt    Supabase's root CA (public, safe to commit)
test/                tests (Vitest + Supertest) and their throwaway database
db/
  schema.sql         tables, indexes, functions, views (for a fresh install)
  seed.sql           test data (empties the tables first!)
  migrations/
    001_translate_to_english.sql   converts the old Romanian database in place
    002_user_roles.sql             roles: admin / analyst (user_roles + set_user_role)
    003_incident_audit_log.sql     audit log: incident_events + triggers
    004_harden_functions.sql       literal search (escape_like), error codes for "not found"
    005_inet_timestamptz.sql       INET addresses, TIMESTAMPTZ incident times, faster v_client_risk
    006_user_role_events.sql       access log: user_role_events + trigger on user_roles
    007_incident_deadlines.sql     deadlines by severity: incident_sla, incident_due_at
    008_analyst_email_and_need_to_know.sql  analysts need a valid, unique email; incident owner in v_client_history
    009_client_contact_rules.sql   clients need a valid email; phones in international format (+40...)
    010_data_integrity_fixes.sql   audit log allows deleting a login; case-insensitive tax ID/email; more CHECKs
```

## Authentication

Every route except `/api/health` needs a logged-in user. Send the Supabase access token:

```
Authorization: Bearer <access_token>
```

The backend checks the token's signature with Supabase's public keys
(`SUPABASE_URL/auth/v1/.well-known/jwks.json`), its issuer and its audience (`authenticated`).
A missing, expired or forged token gets `401`. `GET /api/me` returns the logged-in user.
Accounts are created by an administrator in Supabase → *Authentication → Users*.

CORS only allows the address(es) in `FRONTEND_URL`.

### Hardening

- **Security headers** with `helmet` (no `X-Powered-By`, `nosniff`, CSP, HSTS…).
- **Rate limits** (`src/rateLimit.ts`): `RATE_LIMIT_PER_MINUTE` requests per IP (default 300) and
  `RATE_LIMIT_WRITES_PER_MINUTE` changes per logged-in user (default 60). Behind a reverse proxy set
  `TRUST_PROXY` so the real client IP is used. Counts are kept in memory (one server).
- **Request bodies** are limited to 100 kB (413); invalid JSON is a clean 400.
- **Search** escapes `%` and `_` (`escape_like`), so they are matched literally.
- **Database function errors** carry codes: `no_data_found` (P0002) becomes 404, other rules (P0001) 400.

### Client contact details

A client's email is required and checked the same way as an analyst's (format and domain). The phone number is
optional; when given it must include its country code and be a real number for that country (right length and
prefixes, checked with `libphonenumber-js`). It is stored in international format without spaces
(`+40722000111`), however it was typed (`+40 722-000 111`). In the app the country is picked from a menu.

### Analyst emails

Every analyst must have an email address. It is trimmed and stored in lower case, must have a valid format,
and its domain must exist and be able to receive mail (a DNS lookup in `src/email.ts`), which catches typos
such as `gmail.con`. If the system's DNS does not answer, public DNS (1.1.1.1, 8.8.8.8) is asked; if that fails too, the address is accepted, so a network problem never blocks
anyone. Emails are unique regardless of capitals. The database enforces the same rule for new and edited
analysts (`analysts_email_check`); analysts saved earlier without one are flagged on the Analysts page.

### Roles

What a login may do is stored in the `user_roles` table (`db/migrations/002_user_roles.sql`) and read
on every request, so a change applies immediately.

| | admin | analyst | no role |
|---|---|---|---|
| read clients, assets, CVEs, scan results | ✓ | ✓ (clients: id and name only) | – |
| clients' tax ID, phone, email; search by tax ID | ✓ | – | – |
| incidents (lists, details, history, a client's history) | all | their own + unassigned (others: 404) | – |
| colleagues' emails (`/api/analysts`, incident history) | ✓ | – (`null` / "a colleague") | – |
| risk scores, `/reports/monthly`, `/reports/risk`, `/reports/workload` | ✓ | – | – |
| report an incident, record a scan result, mark remediated | ✓ | ✓ (incident for themselves or unassigned) | – |
| change an incident / its status | any | only if assigned to them | – |
| reassign an incident to another analyst | ✓ | – | – |
| create / edit / delete clients, assets, analysts, CVEs | ✓ | – | – |
| delete incidents and detections | ✓ | – | – |

A login with no role gets `403` on everything except `GET /api/me`.
Admins give roles through `/api/users` (the frontend's **Users** page); an admin cannot change or remove their
own role. The first admin, or a change without the app, is made in the Supabase SQL Editor (the login must
exist in *Authentication → Users* first):

```sql
SELECT set_user_role('admin@example.com', 'admin');
SELECT set_user_role('maria.ionescu@cybersec.ro', 'analyst', 2);  -- 2 = her id in the analysts table
DELETE FROM user_roles WHERE user_id = (SELECT id FROM auth.users WHERE email = 'someone@example.com');  -- revoke
```

## Endpoints

| Method | Route | What it does | F |
|---|---|---|---|
| GET | `/api/clients?q=gamma` | list clients / search by name (admins also by tax ID) | 4 |
| GET | `/api/clients/:id` | one client | 1 |
| GET | `/api/clients/:id/assets` | the client's assets | 1 |
| GET | `/api/clients/:id/history` | the client's incidents + vulnerabilities | 7 |
| GET | `/api/clients/:id/risk` | risk score, the `client_risk_score` function (admin only) | proc. |
| POST / PATCH / DELETE | `/api/clients`, `/api/clients/:id` | create / update / delete | 1 |
| GET | `/api/assets?ip=192.168&client_id=2` | list assets / search by IP start or subnet (`ip=10.0.0.0/8`) | 4 |
| GET | `/api/assets/:id/vulnerabilities` | vulnerabilities found on the asset | 3 |
| POST / PATCH / DELETE | `/api/assets`, `/api/assets/:id` | create / update / delete | 1 |
| GET | `/api/analysts`, `/api/analysts/:id` | analysts | – |
| GET | `/api/analysts/:id/incidents` | the analyst's open incidents | 5 |
| POST / PATCH / DELETE | `/api/analysts`, `/api/analysts/:id` | manage analysts | – |
| GET | `/api/vulnerabilities` | the CVE catalog | – |
| POST / PATCH / DELETE | `/api/vulnerabilities`, `/api/vulnerabilities/:id` | manage the catalog | – |
| POST | `/api/vulnerabilities/import` | `{"cve_code":"CVE-2024-6387"}`: add a CVE from the NVD (201), or refresh it (200) (admin only) | NVD |
| GET | `/api/incidents?status=open&analyst_id=1&client_id=3` | incidents, with filters; `analyst_id=none` for the unassigned ones | 5 |
| POST | `/api/incidents` | report an incident | 2 |
| PATCH | `/api/incidents/:id/status` | change status (`{"status":"resolved"}`) | 6 |
| PATCH / DELETE | `/api/incidents/:id` | update / delete | – |
| GET | `/api/incidents/:id/history` | the incident's audit log (kept after it is deleted) | audit |
| GET | `/api/audit?limit=100&user=maria` | latest changes to all incidents; `user` is any part of an email (admin only) | audit |
| GET | `/api/users` | every login with its role and linked analyst (admin only) | users |
| PUT | `/api/users/:id/role` | give or change a role: `{"role":"admin"}` or `{"role":"analyst","analyst_id":2}` (admin only) | users |
| DELETE | `/api/users/:id/role` | remove access; the login stays (admin only) | users |
| GET | `/api/users/events?limit=100` | the access log: who gave or removed which role (admin only) | users |
| GET | `/api/detections?asset_id=7&status=open` | detected vulnerabilities | 3 |
| POST | `/api/detections` | record a scan result | 3 |
| PATCH | `/api/detections/:assetId/:vulnerabilityId/remediate` | mark as remediated | 6 |
| DELETE | `/api/detections/:assetId/:vulnerabilityId` | delete a detection | – |
| GET | `/api/reports/monthly` | incidents per month and severity, for the chart (admin only) | 8 |
| GET | `/api/reports/risk` | clients ranked by risk (admin only) | proc. |
| GET | `/api/reports/open-incidents` | every unresolved incident the caller may see, the most urgent deadline first | 5 |
| GET | `/api/reports/my-work` | the logged-in analyst's counts and unresolved incidents (404 if not an analyst) | SLA |
| GET | `/api/reports/workload` | per analyst (+ unassigned): open, in progress, overdue, due in 24 h, resolved in 30 days (admin only) | SLA |

### Lists and pagination

The lists of clients, assets, vulnerabilities, incidents and detections take `?limit=` (1–1000, default 500)
and `?offset=`; the total number of matching rows is in the `X-Total-Count` response header.

### Formats

- `ip_address`: an IPv4 or IPv6 address (`192.168.1.10`, `2001:db8::1`), stored as `INET`.
- `occurred_at`: an ISO date-time **with a time zone** (`2026-11-24T16:30:00+02:00` or `…Z`); it is
  stored as an exact moment (`TIMESTAMPTZ`) and returned in UTC (`2026-11-24T14:30:00.000Z`). A time
  without a zone is refused, since it would be ambiguous. Monthly reports count months in Romanian time.

Allowed values: severity `low` · `medium` · `high` · `critical`; incident status `open` · `in progress` · `resolved`;
detection status `open` · `remediated`.

### Example

```bash
curl -X POST http://localhost:3000/api/incidents \
  -H "Authorization: Bearer <access_token>" \
  -H "Content-Type: application/json" \
  -d '{"type":"phishing","severity":"high","asset_id":2,"analyst_id":1}'
```

## Error responses

| Code | When |
|---|---|
| 401 | not logged in, or the session expired |
| 413 | request body over 100 kB |
| 429 | rate limit reached (see the `RateLimit` response header) |
| 403 | logged in, but the role does not allow it |
| 400 | invalid data (missing field, unknown severity, CVSS > 10, ID that is not a number, referenced record missing) |
| 404 | the resource does not exist, or is another analyst's incident |
| 409 | duplicate value (tax ID, email, CVE code) or deleting a record that is used elsewhere |

Every error has the shape `{"error": "message", "details": [...]}`.

## Deadlines (SLA)

Every incident must be resolved within a time set by its severity, counted from when it occurred
(`db/migrations/007_incident_deadlines.sql`):

| critical | high | medium (or none) | low |
|---|---|---|---|
| 4 hours | 24 hours | 72 hours | 168 hours (7 days) |

The deadline is computed when read (`incident_due_at`), so changing the severity moves it. Incident lists
include `due_at` and `overdue` (past the deadline and not resolved). "Resolved in the last 30 days"
comes from the audit log: an incident someone set to `resolved` in that time.

## CVE import from the NVD

`POST /api/vulnerabilities/import` looks the CVE up in NIST's National Vulnerability Database (API 2.0,
`src/nvd.ts`) and stores its English description and CVSS base score:

- **Score:** NVD's own (Primary) score, CVSS **v3.1** first, then v3.0, v4.0, v2. The answer says which
  version was used (`cvss_version`).
- **Description:** shortened to 200 characters (the column's size); the full text is one click away on NVD.
- A CVE already in the catalog is **updated** (200), never duplicated.
- Errors: not in the NVD → 404; still being analysed (no score) or rejected → 422; NVD's rate limit → 503;
  NVD down or not answering within 15 s → 502.
- Without an API key NVD allows about 5 lookups per 30 seconds. For more, request a free key and set
  `NVD_API_KEY` in `.env`. Only the CVE code is sent to NVD.

## Audit log

Every change to an incident is written to `incident_events` by a database trigger
(`trg_incidents_audit`): **who** (user id and email), **when**, and **what**. For an edit, only the changed
fields are stored, as `{"field": {"old": …, "new": …}}`; a created or deleted incident keeps the whole row.

- On write requests the backend runs each statement in a transaction that first calls
  `set_config('app.user_id', …, true)`, so the trigger knows who is calling. The setting lasts only for that
  transaction and never carries over to another request.
- Changes made outside the API (SQL Editor, `seed.sql`) are logged too, with no user.
- The log is **append-only**: a trigger refuses `UPDATE` and `DELETE` on it. Entries are kept after the
  incident is deleted, including when it is removed through its asset or client. The one exception: when a
  login is deleted in Supabase, `changed_by` becomes empty; the email stays, so the log still says who it was.

Role changes are logged the same way, in `user_role_events` (trigger `trg_user_roles_audit`): who gave,
changed or removed which role for which login, with the old and new role. Also append-only, and kept
after the login is deleted.

## Security

Every table has Row Level Security enabled with no policies, so the public Supabase API (`anon` key) sees nothing.
The database connection is encrypted and the server's certificate is verified against
`certs/supabase-ca.crt` (host name included), so nobody in between can pose as the database.

Only this backend reads the data, through the direct connection in `.env`, which stays on the server,
and only for requests carrying a valid login token.

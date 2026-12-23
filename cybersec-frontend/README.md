# CyberSecurity APP – Frontend

The application's interface, in **React 19 + TypeScript**, built with **Vite**.
It talks to the Express backend through the API at `http://localhost:3000/api`.

## Getting started

1. Start the **backend** first (in another terminal): `npm run dev` in the `cybersec-backend` folder.
2. Copy `.env.example` to `.env.local` and fill in the Supabase project URL and publishable key
   (Supabase → *Project Settings → API*).
3. In this folder:
   ```bash
   npm install
   npm run dev
   ```
4. Open <http://localhost:5173> and log in.

## Logging in

The app uses **Supabase Auth** (email + password). There is no public sign-up: an administrator creates
the accounts in Supabase → *Authentication → Users → Add user*. After login, every request to the backend
carries the user's access token (`Authorization: Bearer …`); if the backend answers 401, the app logs out.

Each login also needs a role (**admin** or **analyst**, see the backend README). The app reads it from
`GET /api/me` and hides the buttons the role may not use; the backend enforces the same rules.
A login without a role sees a "No access yet" page.

Keep both terminal windows open: one for the backend (port 3000) and one for the frontend (port 5173).

## Structure

```
src/
  main.tsx                 the starting point (React + Router + notifications)
  App.tsx                  the routes: which page shows at which address
  index.css                the styles (colors are variables in :root)
  utils.ts                 date formatting, cleaning up form values
  lib/
    supabase.ts            the Supabase client (used only for login/logout)
    csv.ts                 CSV export, safe against formula injection (+ csv.test.ts)
    exports.ts             the columns of each export
    phone.ts               phone numbers: countries and prefixes, checking, formatting (+ phone.test.ts)
    emailTypo.ts           "Did you mean gmail.com?" for likely typos (+ emailTypo.test.ts)
    deadline.ts            "overdue by 3 days" / "due in 5 h" labels (+ deadline.test.ts)
  auth/
    AuthContext.ts         useAuth(): session, role, signOut; usePermissions(): what the user may do
    AuthProvider.tsx       keeps track of the logged-in user
  api/
    types.ts               the shape of the data coming from the backend
    client.ts              every request to the backend (one function per endpoint)
  hooks/
    useApi.ts              loading data (loading / error / reload) + debounce
    useAction.ts           saving, deleting…: one at a time, with its error message
    useFields.ts           the text fields of a form
  components/
    Layout.tsx             the side menu + the content area
    ui.tsx                 badges, messages, modal window, form fields, number cards
    Form.tsx               the frame of every form in a window: error, fields, Cancel / Save
    ToastContext.ts        useToast(): shows a short notification
    Toast.tsx              draws the notifications
    MonthlyChart.tsx       the monthly incidents chart (F8)
    ClientForm.tsx         create/edit a client (F1)
    PhoneInput.tsx         phone field: country menu (prefix) + number
    EmailInput.tsx         email field: warns about a likely typo and offers to correct it
    PhoneText.tsx          a phone number as text; an invalid old one is flagged
    AssetForm.tsx          create/edit an asset (F1)
    IncidentsTable.tsx     incidents table: status change (F6), History; admins also assign and delete
    ExportButton.tsx       "Export CSV" button
    IncidentHistory.tsx    an incident's audit log as a timeline
  pages/
    Login.tsx              the login form
    NoAccess.tsx           shown to a login that has no role yet
    Dashboard.tsx          my work (analysts), unresolved incidents; admins: key numbers, chart, risk ranking, workload
    Clients.tsx            list + search (F4) + CRUD (F1)
    ClientDetail.tsx       assets, history (F7); admins: contact details, risk score
    Assets.tsx             list + search by IP (F4)
    AssetDetail.tsx        scan results (F3) + remediation (F6)
    Incidents.tsx          report (F2), filters (F5), status (F6)
    Analysts.tsx           the team, "My incidents" (F5); admins add, edit and delete analysts
    Vulnerabilities.tsx    the CVE catalog, with "Import from NVD"
    Activity.tsx           admin only: latest changes to all incidents
    Users.tsx              admin only: logins, their roles, the access log
```

## Exports

- **Export CSV** on the incidents, assets, CVE catalog and activity pages, the dashboard's reports and a
  client's assets and history. It saves what the page shows (with its filters), as UTF-8 with a BOM so Excel
  shows ă, î, ș, ț correctly. Times are in local time (`2026-07-04 09:15`).
- **Formula injection:** text that starts with `=`, `+`, `-`, `@`, a tab or a line break
  (also after leading spaces) gets a leading `'`, so a malicious incident description such as `=HYPERLINK(...)` cannot run as a formula when
  the file is opened in Excel or LibreOffice (OWASP's advice).
- **Print / Save as PDF** on a client's page prints it as a client security report: no menu or buttons, a
  heading with the date and who prepared it, column names repeated on every page. Choose *Save as PDF* as
  the printer.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | starts the development server (reloads on every save) |
| `npm run build` | checks the TypeScript types and builds the final version into `dist/` |
| `npm run preview` | serves the `dist/` build so you can check it |
| `npm test` | runs the unit tests (Vitest) |
| `npm run lint` | checks the code (oxlint) |

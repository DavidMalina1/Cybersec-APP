# CyberSecurity APP – Frontend

The application's interface, in **React 19 + TypeScript**, built with **Vite**.
It talks to the Express backend through the API at `http://localhost:3000/api`.

## Getting started

1. Start the **backend** first (in another terminal): `npm run dev` in the `cybersec-backend` folder.
2. In this folder:
   ```bash
   npm install
   npm run dev
   ```
3. Open <http://localhost:5173>.

Keep both terminal windows open: one for the backend (port 3000) and one for the frontend (port 5173).

## Structure

```
src/
  main.tsx                 the starting point (React + Router + notifications)
  App.tsx                  the routes: which page shows at which address
  index.css                the styles (colors are variables in :root)
  utils.ts                 date formatting, cleaning up form values
  api/
    types.ts               the shape of the data coming from the backend
    client.ts              every request to the backend (one function per endpoint)
  hooks/
    useApi.ts              loading data (loading / error / reload) + debounce
  components/
    Layout.tsx             the side menu + the content area
    ui.tsx                 badges, messages, modal window, form fields
    Toast.tsx              short notifications (React Context)
    MonthlyChart.tsx       the monthly incidents chart (F8)
    ClientForm.tsx         create/edit a client (F1)
    AssetForm.tsx          create/edit an asset (F1)
    IncidentsTable.tsx     incidents table with status change (F6)
  pages/
    Dashboard.tsx          key numbers, chart, risk ranking
    Clients.tsx            list + search (F4) + CRUD (F1)
    ClientDetail.tsx       assets, risk score, history (F7)
    Assets.tsx             list + search by IP (F4)
    AssetDetail.tsx        scan results (F3) + remediation (F6)
    Incidents.tsx          report (F2), filters (F5), status (F6)
    Analysts.tsx           "My incidents" (F5)
    Vulnerabilities.tsx    the CVE catalog
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | starts the development server (reloads on every save) |
| `npm run build` | checks the TypeScript types and builds the final version into `dist/` |
| `npm run preview` | serves the `dist/` build so you can check it |

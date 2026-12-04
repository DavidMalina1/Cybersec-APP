import express from "express";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cors from "cors";
import helmet from "helmet";
import { requestLimiter, writeLimiter } from "./rateLimit.js";
import { pool } from "./db.js";
import { requireAuth, requireRole } from "./auth.js";
import { errorHandler, notFoundRoute } from "./errors.js";
import { clients } from "./routes/clients.js";
import { assets } from "./routes/assets.js";
import { analysts } from "./routes/analysts.js";
import { vulnerabilities } from "./routes/vulnerabilities.js";
import { incidents } from "./routes/incidents.js";
import { detections } from "./routes/detections.js";
import { reports } from "./routes/reports.js";
import { audit } from "./routes/audit.js";
import { users } from "./routes/users.js";

export const app = express();

// Behind a reverse proxy (e.g. when deployed), set TRUST_PROXY=1 so rate limits see the real client IP.
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

// Security headers (and no "X-Powered-By: Express" telling attackers what we run).
// The Content Security Policy matters when this server also serves the frontend (SERVE_FRONTEND):
// scripts only from this site, and the browser may call only this API and Supabase (for logging in).
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        connectSrc: ["'self'", ...(process.env.SUPABASE_URL ? [process.env.SUPABASE_URL] : [])],
        // Upgrading http to https is right online, but breaks a local test on http://localhost
        upgradeInsecureRequests: process.env.NODE_ENV === "production" ? [] : null,
      },
    },
  }),
);

// Only the frontend's address may call the API from a browser (comma-separated list allowed).
const allowedOrigins = (process.env.FRONTEND_URL ?? "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
app.use(cors({ origin: allowedOrigins, exposedHeaders: ["X-Total-Count"] })); // the browser may read the list total
app.use("/api", requestLimiter());
app.use(express.json({ limit: "100kb" })); // larger bodies are refused with 413

// Checks that the server is running and the database answers (public, no login needed)
app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok", database: "connected" });
});

// Production (one server for everything): also serve the built frontend (cybersec-frontend/dist).
// Every address that is not /api gets index.html, so React Router can show the right page.
if (process.env.SERVE_FRONTEND === "true") {
  const dist = process.env.FRONTEND_DIST ?? fileURLToPath(new URL("../../cybersec-frontend/dist", import.meta.url));
  if (!existsSync(`${dist}/index.html`)) {
    throw new Error(`SERVE_FRONTEND is on, but there is no built frontend at ${dist}. Run "npm run build" in cybersec-frontend.`);
  }
  // Files with a hash in their name (assets/index-AbC123.js) never change: the browser may keep them a year
  app.use("/assets", express.static(`${dist}/assets`, { immutable: true, maxAge: "1y" }));
  app.use(express.static(dist, { index: false }));
  app.get(/^(?!\/api(\/|$)).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache"); // always ask for the latest index.html after a deploy
    res.sendFile(`${dist}/index.html`);
  });
}

// Every route below needs a logged-in user
app.use("/api", requireAuth);
app.use("/api", writeLimiter());

// Who is logged in (the frontend uses it to show the user's email)
app.get("/api/me", (req, res) => {
  res.json(req.user);
});

// Everything else needs a role: admin or analyst (see db/migrations/002_user_roles.sql).
// Admin-only routes add adminOnly; incidents also check who the incident is assigned to.
app.use("/api", requireRole("admin", "analyst"));

app.use("/api/clients", clients);
app.use("/api/assets", assets);
app.use("/api/analysts", analysts);
app.use("/api/vulnerabilities", vulnerabilities);
app.use("/api/incidents", incidents);
app.use("/api/detections", detections);
app.use("/api/reports", reports);
app.use("/api/audit", audit);
app.use("/api/users", users);

app.use(notFoundRoute);
app.use(errorHandler);

import express from "express";
import cors from "cors";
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

export const app = express();

// Only the frontend's address may call the API from a browser (comma-separated list allowed).
const allowedOrigins = (process.env.FRONTEND_URL ?? "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

// Checks that the server is running and the database answers (public, no login needed)
app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok", database: "connected" });
});

// Every route below needs a logged-in user
app.use("/api", requireAuth);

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

app.use(notFoundRoute);
app.use(errorHandler);

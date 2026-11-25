import express from "express";
import cors from "cors";
import { pool } from "./db.js";
import { errorHandler, notFoundRoute } from "./errors.js";
import { clients } from "./routes/clients.js";
import { assets } from "./routes/assets.js";
import { analysts } from "./routes/analysts.js";
import { vulnerabilities } from "./routes/vulnerabilities.js";
import { incidents } from "./routes/incidents.js";
import { detections } from "./routes/detections.js";
import { reports } from "./routes/reports.js";

export const app = express();

app.use(cors()); // lets the frontend (on another port) call the API
app.use(express.json());

// Checks that the server is running and the database answers
app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ status: "ok", database: "connected" });
});

app.use("/api/clients", clients);
app.use("/api/assets", assets);
app.use("/api/analysts", analysts);
app.use("/api/vulnerabilities", vulnerabilities);
app.use("/api/incidents", incidents);
app.use("/api/detections", detections);
app.use("/api/reports", reports);

app.use(notFoundRoute);
app.use(errorHandler);

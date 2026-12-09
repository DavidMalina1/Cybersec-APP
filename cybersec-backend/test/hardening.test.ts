// Hardening: security headers, broken request bodies, rate limits, literal search, error codes.
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, as, resetDb } from "./helpers.js";
import { requestLimiter, writeLimiter } from "../src/rateLimit.js";
import { errorHandler } from "../src/errors.js";
import { pool } from "../src/db.js";

beforeEach(resetDb);

describe("security headers", () => {
  it("does not reveal the server software and sets helmet's headers", async () => {
    const res = await anonymous().get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["content-security-policy"]).toBeDefined();
    expect(res.headers["strict-transport-security"]).toBeDefined();
  });
});

describe("broken request bodies", () => {
  it("400 (not 500) for invalid JSON", async () => {
    const res = await anonymous().post("/api/clients").set("Content-Type", "application/json").send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("The request body is not valid JSON");
  });

  it("413 for a body over 100 kB", async () => {
    const res = await as("admin").post("/api/clients", { name: "x".repeat(200_000) });
    expect(res.status).toBe(413);
  });
});

describe("rate limits", () => {
  // A tiny app with the real limiters set very low, so the test does not need hundreds of requests
  function appWith(limits: { requests: number; writes: number }) {
    const app = express();
    app.use(requestLimiter(limits.requests));
    app.use((req, _res, next) => { req.user = { id: String(req.headers["x-user"]), role: "admin", analyst_id: null }; next(); });
    app.use(writeLimiter(limits.writes));
    app.all("/", (_req, res) => { res.json({ ok: true }); });
    app.use(errorHandler);
    return app;
  }

  it("answers 429 after too many requests from one address", async () => {
    const app = appWith({ requests: 3, writes: 100 });
    for (let i = 0; i < 3; i++) expect((await request(app).get("/")).status).toBe(200);
    const res = await request(app).get("/");
    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/Too many requests/);
  });

  it("limits changes per user, not reads, and not other users", async () => {
    const app = appWith({ requests: 100, writes: 2 });
    const post = (user: string) => request(app).post("/").set("x-user", user);
    expect((await post("alice")).status).toBe(200);
    expect((await post("alice")).status).toBe(200);
    expect((await post("alice")).status).toBe(429);              // alice changed too much
    expect((await request(app).get("/").set("x-user", "alice")).status).toBe(200); // she can still read
    expect((await post("bob")).status).toBe(200);                // bob has his own quota
  });

  it("tells the client its remaining quota", async () => {
    const res = await anonymous().get("/api/health");
    expect(res.headers["ratelimit-policy"] ?? res.headers["ratelimit"]).toBeDefined();
  });
});

describe("search treats % and _ literally", () => {
  it("'_' and '%' no longer match every client", async () => {
    expect((await as("admin").get("/api/clients?q=_")).body).toEqual([]);
    expect((await as("admin").get("/api/clients?q=%25")).body).toEqual([]); // %25 = "%"
  });

  it("still finds a name that really contains them", async () => {
    await pool.query("INSERT INTO clients (name, email) VALUES ('Promo 100% SRL', 'a@promo.ro'), ('Data_Center SA', 'b@dc.ro')");
    const names = async (q: string) =>
      (await as("admin").get(`/api/clients?q=${encodeURIComponent(q)}`)).body.map((c: { name: string }) => c.name);
    expect(await names("100%")).toEqual(["Promo 100% SRL"]);
    expect(await names("a_c")).toEqual(["Data_Center SA"]);
  });

  it("IP search: '_' is not a wildcard either", async () => {
    expect((await as("admin").get("/api/assets?ip=10_")).body).toEqual([]);
    expect((await as("admin").get("/api/assets?ip=10.")).body.length).toBe(3);
  });
});

describe("error codes from the database functions", () => {
  it("'does not exist' -> 404, decided by the error code", async () => {
    expect((await as("admin").get("/api/clients/9999/risk")).status).toBe(404);
    expect((await as("admin").patch("/api/detections/1/7/remediate")).status).toBe(404); // never detected there
  });

  it("other rules enforced by the functions -> 400", async () => {
    await expect(pool.query("SELECT set_incident_status(12, 'closed')")).rejects.toMatchObject({ code: "P0001" });
    await expect(pool.query("SELECT set_incident_status(999, 'open')")).rejects.toMatchObject({ code: "P0002" });
  });
});

// Production mode (SERVE_FRONTEND=true): the API server also serves the built frontend.
// A fresh copy of the app is loaded with that setting and a small fake frontend build.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Express } from "express";

let app: Express;

beforeAll(async () => {
  const dist = mkdtempSync(join(tmpdir(), "frontend-dist-"));
  mkdirSync(join(dist, "assets"));
  writeFileSync(join(dist, "index.html"), "<!doctype html><title>CyberSecurity APP</title><div id=root></div>");
  writeFileSync(join(dist, "assets", "index-AbC123.js"), "console.log('app')");
  writeFileSync(join(dist, "favicon.svg"), "<svg/>");

  vi.stubEnv("SERVE_FRONTEND", "true");
  vi.stubEnv("FRONTEND_DIST", dist);
  vi.resetModules();
  ({ app } = await import("../src/app.js"));
  vi.unstubAllEnvs();
});

describe("serving the frontend", () => {
  it("serves index.html for the home page and for every app page (React Router)", async () => {
    for (const path of ["/", "/clients/3", "/incidents"]) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(200);
      expect(res.text).toContain("CyberSecurity APP");
      expect(res.headers["cache-control"]).toBe("no-cache");
    }
  });

  it("serves the built files; hashed assets are cached for a year", async () => {
    const js = await request(app).get("/assets/index-AbC123.js");
    expect(js.status).toBe(200);
    expect(js.headers["cache-control"]).toMatch(/max-age=31536000.*immutable/);
    expect((await request(app).get("/favicon.svg")).status).toBe(200);
  });

  it("leaves /api alone: never index.html, and data still needs a login", async () => {
    const unknown = await request(app).get("/api/nope");
    expect(unknown.status).toBe(401); // every /api route checks the login first
    expect(unknown.body.error).toBeDefined();
    expect((await request(app).get("/api/clients")).status).toBe(401);
    expect((await request(app).get("/api/health")).body).toMatchObject({ status: "ok" });
  });

  it("the Content Security Policy allows only this site and Supabase", async () => {
    const csp = (await request(app).get("/")).headers["content-security-policy"];
    expect(csp).toContain(`connect-src 'self' ${process.env.SUPABASE_URL}`);
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("upgrade-insecure-requests"); // not in production mode here
  });
});

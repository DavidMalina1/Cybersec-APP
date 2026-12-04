// Login: which requests get through, and which are refused.
import { beforeAll, describe, expect, it } from "vitest";
import { anonymous, as, resetDb, token, USERS } from "./helpers.js";

beforeAll(resetDb);

describe("authentication", () => {
  it("the health check is public", async () => {
    const res = await anonymous().get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", database: "connected" });
  });

  it("refuses a request without a token", async () => {
    const res = await anonymous().get("/api/clients");
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Not logged in");
  });

  it("refuses a token that is not a JWT", async () => {
    const res = await anonymous().get("/api/clients").set("Authorization", "Bearer not.a.jwt");
    expect(res.status).toBe(401);
  });

  it.each([
    ["expired", { expired: true }],
    ["signed with another key (forged)", { foreignKey: true }],
    ["for another audience", { audience: "anon" }],
    ["from another issuer", { issuer: "https://evil.example/auth/v1" }],
  ])("refuses a token that is %s", async (_label, opts) => {
    const res = await anonymous()
      .get("/api/clients")
      .set("Authorization", `Bearer ${await token("admin", opts)}`);
    expect(res.status).toBe(401);
  });

  it("accepts a valid token", async () => {
    const res = await as("admin").get("/api/clients");
    expect(res.status).toBe(200);
  });

  it("/api/me tells who is logged in and their role", async () => {
    expect((await as("admin").get("/api/me")).body).toEqual({
      id: USERS.admin.id, email: USERS.admin.email, role: "admin", analyst_id: null,
    });
    expect((await as("analyst1").get("/api/me")).body).toMatchObject({ role: "analyst", analyst_id: 1 });
  });

  it("a login without a role can call /api/me but nothing else", async () => {
    expect((await as("norole").get("/api/me")).body).toMatchObject({ role: null });
    const res = await as("norole").get("/api/clients");
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/no role/);
  });

  it("a removed role applies on the next request (no re-login needed)", async () => {
    const { pool } = await import("../src/db.js");
    await pool.query("DELETE FROM user_roles WHERE user_id = $1", [USERS.analyst2.id]);
    expect((await as("analyst2").get("/api/clients")).status).toBe(403);
    await pool.query("SELECT set_user_role($1, 'analyst', 2)", [USERS.analyst2.email]);
    expect((await as("analyst2").get("/api/clients")).status).toBe(200);
  });
});

describe("CORS", () => {
  it("allows the frontend's address", async () => {
    const res = await anonymous().get("/api/health").set("Origin", "http://localhost:5173");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
  });

  it("does not allow other websites", async () => {
    const res = await anonymous().get("/api/health").set("Origin", "https://evil.example");
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

// User management (admins only): list logins, give / change / remove roles, the access log.
import { beforeEach, describe, expect, it } from "vitest";
import { as, resetDb, USERS } from "./helpers.js";
import { pool } from "../src/db.js";

beforeEach(resetDb);
const admin = () => as("admin");
const role = (who: keyof typeof USERS) => `/api/users/${USERS[who].id}/role`;

describe("who may manage users", () => {
  it("analysts get 403 on every users route", async () => {
    expect((await as("analyst1").get("/api/users")).status).toBe(403);
    expect((await as("analyst1").get("/api/users/events")).status).toBe(403);
    expect((await as("analyst1").put(role("analyst2"), { role: "admin" })).status).toBe(403);
    expect((await as("analyst1").delete(role("analyst2"))).status).toBe(403);
  });

  it("an analyst cannot make themselves admin", async () => {
    expect((await as("analyst1").put(role("analyst1"), { role: "admin" })).status).toBe(403);
    expect((await as("analyst1").get("/api/me")).body.role).toBe("analyst");
  });
});

describe("GET /api/users", () => {
  it("lists every login with its role, including logins without one", async () => {
    const { status, body } = await admin().get("/api/users");
    expect(status).toBe(200);
    expect(body.map((u: { email: string }) => u.email)).toEqual([
      "admin@test.local", "andrei@test.local", "maria@test.local", "nobody@test.local",
    ]);
    expect(body[1]).toMatchObject({ role: "analyst", analyst_id: 1, analyst: "Andrei Popescu" });
    expect(body[3]).toMatchObject({ role: null, analyst_id: null });
  });
});

describe("PUT /api/users/:id/role", () => {
  it("gives a login without a role access, at once", async () => {
    expect((await as("norole").get("/api/clients")).status).toBe(403);
    const res = await admin().put(role("norole"), { role: "analyst", analyst_id: 3 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: "nobody@test.local", role: "analyst", analyst_id: 3 });
    expect((await as("norole").get("/api/clients")).status).toBe(200); // the next request already works
  });

  it("promotes an analyst to admin (analyst link removed)", async () => {
    const res = await admin().put(role("analyst2"), { role: "admin" });
    expect(res.body).toMatchObject({ role: "admin", analyst_id: null });
    expect((await as("analyst2").get("/api/audit")).status).toBe(200);
  });

  it("refuses an analyst role without an analyst, or an unknown role", async () => {
    expect((await admin().put(role("norole"), { role: "analyst" })).status).toBe(400);
    expect((await admin().put(role("norole"), { role: "superuser" })).status).toBe(400);
    expect((await admin().put(role("norole"), {})).status).toBe(400);
  });

  it("refuses an analyst already linked to another login (409) or one that does not exist (400)", async () => {
    const taken = await admin().put(role("norole"), { role: "analyst", analyst_id: 1 });
    expect(taken.status).toBe(409);
    expect(taken.body.error).toMatch(/already linked/);
    const missing = await admin().put(role("norole"), { role: "analyst", analyst_id: 999 });
    expect(missing.status).toBe(400);
    expect(missing.body.error).toBe("Referenced record does not exist");
  });

  it("404 for an unknown login, 400 for a malformed ID", async () => {
    expect((await admin().put("/api/users/00000000-0000-4000-8000-0000000000ff/role", { role: "admin" })).status).toBe(404);
    expect((await admin().put("/api/users/123/role", { role: "admin" })).status).toBe(400);
  });

  it("an admin cannot change their own role (no lock-out)", async () => {
    const res = await admin().put(role("admin"), { role: "analyst", analyst_id: 3 });
    expect(res.status).toBe(400);
    expect((await admin().get("/api/me")).body.role).toBe("admin");
  });
});

describe("DELETE /api/users/:id/role", () => {
  it("removes access at once; the login itself stays", async () => {
    expect((await admin().delete(role("analyst1"))).status).toBe(204);
    expect((await as("analyst1").get("/api/clients")).status).toBe(403);
    const users = (await admin().get("/api/users")).body;
    expect(users.find((u: { email: string }) => u.email === "andrei@test.local")).toMatchObject({ role: null });
  });

  it("404 when the login has no role; an admin cannot remove their own", async () => {
    expect((await admin().delete(role("norole"))).status).toBe(404);
    expect((await admin().delete(role("admin"))).status).toBe(400);
  });
});

describe("access log", () => {
  it("logs who granted, changed and revoked which role", async () => {
    await admin().put(role("norole"), { role: "analyst", analyst_id: 3 });
    await admin().put(role("norole"), { role: "admin" });
    await admin().delete(role("norole"));
    const events = (await admin().get("/api/users/events?limit=3")).body;
    expect(events).toMatchObject([
      { action: "revoked", user_email: "nobody@test.local", changed_by_email: "admin@test.local", old_role: "admin", new_role: null },
      { action: "changed", old_role: "analyst", new_role: "admin", old_analyst_id: 3, new_analyst_id: null },
      { action: "granted", new_role: "analyst", new_analyst_id: 3, old_role: null },
    ]);
  });

  it("setting the same role again logs nothing; failed changes log nothing", async () => {
    const count = async () => Number((await pool.query("SELECT count(*) FROM user_role_events")).rows[0].count);
    const before = await count();
    await admin().put(role("analyst1"), { role: "analyst", analyst_id: 1 }); // unchanged
    await admin().put(role("norole"), { role: "analyst", analyst_id: 1 }); // 409
    expect(await count()).toBe(before);
  });

  it("is append-only", async () => {
    await expect(pool.query("DELETE FROM user_role_events")).rejects.toMatchObject({ code: "42501" });
    await expect(pool.query("UPDATE user_role_events SET action = 'granted'")).rejects.toMatchObject({ code: "42501" });
  });

  it("changes made outside the app (SQL Editor) are logged with no user", async () => {
    const events = (await admin().get("/api/users/events")).body;
    // resetDb gives the test logins their roles with set_user_role, straight in the database
    expect(events.filter((e: { changed_by_email: string | null }) => e.changed_by_email === null)).toHaveLength(3);
  });
});

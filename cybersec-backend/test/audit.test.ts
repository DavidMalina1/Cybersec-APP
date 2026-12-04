// Audit log: every change to an incident is recorded with who, when and what.
import { beforeEach, describe, expect, it } from "vitest";
import { as, resetDb, USERS } from "./helpers.js";
import { pool } from "../src/db.js";

beforeEach(resetDb);

const historyOf = async (id: number) => (await as("admin").get(`/api/incidents/${id}/history`)).body;

describe("incident history", () => {
  it("seed data is logged as 'created', with no user", async () => {
    const h = await historyOf(12);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ action: "created", new_status: "open", changed_by_email: null });
  });

  it("records a status change with who made it", async () => {
    await as("analyst1").patch("/api/incidents/12/status", { status: "resolved" });
    const last = (await historyOf(12)).at(-1);
    expect(last).toMatchObject({
      action: "status_changed",
      old_status: "open",
      new_status: "resolved",
      changed_by_email: USERS.analyst1.email,
      changes: { status: { old: "open", new: "resolved" } },
    });
    // and the user id, not only the email
    const { rows } = await pool.query("SELECT changed_by FROM incident_events WHERE id = $1", [last.id]);
    expect(rows[0].changed_by).toBe(USERS.analyst1.id);
  });

  it("an edit logs only the fields that changed", async () => {
    await as("admin").patch("/api/incidents/12", { description: "Laptop reimaged", severity: "medium" }); // severity unchanged
    const last = (await historyOf(12)).at(-1);
    expect(last.action).toBe("updated");
    expect(last.changes).toEqual({
      description: { old: "Infected attachment downloaded", new: "Laptop reimaged" },
    });
  });

  it("an edit that changes nothing is not logged", async () => {
    await as("admin").patch("/api/incidents/12", { severity: "medium" });
    expect(await historyOf(12)).toHaveLength(1);
  });

  it("a refused or failed change leaves no trace", async () => {
    await as("analyst1").patch("/api/incidents/11/status", { status: "resolved" }); // 403: not theirs
    await as("admin").patch("/api/incidents/12", { asset_id: 9999 }); // 400: asset does not exist
    expect(await historyOf(11)).toHaveLength(1);
    expect(await historyOf(12)).toHaveLength(1);
  });

  it("records new incidents with their author", async () => {
    const created = await as("analyst2").post("/api/incidents", { type: "malware", severity: "high", asset_id: 4 });
    expect(await historyOf(created.body.id)).toEqual([
      expect.objectContaining({ action: "created", changed_by_email: USERS.analyst2.email, new_status: "open" }),
    ]);
  });

  it("keeps the history after the incident is deleted", async () => {
    await as("admin").delete("/api/incidents/12");
    const h = await historyOf(12);
    expect(h.map((e: { action: string }) => e.action)).toEqual(["created", "deleted"]);
    expect(h[1]).toMatchObject({ changed_by_email: USERS.admin.email, old_status: "open" });
    expect(h[1].changes.description).toBe("Infected attachment downloaded"); // the deleted row is kept
  });

  it("logs incidents removed indirectly, by deleting their asset", async () => {
    await as("admin").delete("/api/assets/4"); // the ERP server: incidents 5 and 6
    for (const id of [5, 6]) {
      expect((await historyOf(id)).at(-1)).toMatchObject({ action: "deleted", changed_by_email: USERS.admin.email });
    }
  });

  it("reading does not write anything", async () => {
    const before = (await pool.query("SELECT count(*) FROM incident_events")).rows[0].count;
    await as("admin").get("/api/incidents");
    await as("admin").get("/api/incidents/12/history");
    expect((await pool.query("SELECT count(*) FROM incident_events")).rows[0].count).toBe(before);
  });
});

describe("the log cannot be tampered with", () => {
  it("entries cannot be edited", async () => {
    await expect(pool.query("UPDATE incident_events SET changed_by_email = 'someone-else'")).rejects.toThrow(/append-only/);
  });

  it("entries cannot be deleted", async () => {
    await expect(pool.query("DELETE FROM incident_events")).rejects.toThrow(/append-only/);
  });

  it("the user of one request does not leak into the next (transaction-local)", async () => {
    await as("analyst1").patch("/api/incidents/12/status", { status: "in progress" });
    // a change made outside the API right after must not be attributed to analyst1
    await pool.query("UPDATE incidents SET status = 'resolved' WHERE id = 12");
    expect((await historyOf(12)).at(-1)).toMatchObject({ new_status: "resolved", changed_by_email: null });
  });
});

describe("GET /api/audit (activity across all incidents)", () => {
  it("is for admins only", async () => {
    expect((await as("analyst1").get("/api/audit")).status).toBe(403);
  });

  it("lists the latest changes first, with the client", async () => {
    await as("analyst1").patch("/api/incidents/12/status", { status: "in progress" });
    await as("analyst2").patch("/api/incidents/11/status", { status: "resolved" });
    const res = await as("admin").get("/api/audit?limit=2");
    expect(res.body.map((e: { incident_id: number }) => e.incident_id)).toEqual([11, 12]);
    expect(res.body[0]).toMatchObject({ changed_by_email: USERS.analyst2.email, client: "Clinica Gamma SRL" });
  });

  it("filters by user", async () => {
    await as("analyst1").patch("/api/incidents/12/status", { status: "in progress" });
    await as("analyst2").patch("/api/incidents/11/status", { status: "resolved" });
    const res = await as("admin").get(`/api/audit?user=${USERS.analyst1.email}`);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].incident_id).toBe(12);
  });

  it("still shows the type of a deleted incident", async () => {
    await as("admin").delete("/api/incidents/12");
    const [latest] = (await as("admin").get("/api/audit?limit=1")).body;
    expect(latest).toMatchObject({ action: "deleted", incident_type: "malware", client: null });
  });
});

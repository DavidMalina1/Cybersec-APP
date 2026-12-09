// Roles: what an admin and an analyst may change. Seed data used here:
//   incident 11 -> assigned to analyst 2 (Maria), incident 12 -> assigned to analyst 1 (Andrei)
import { beforeEach, describe, expect, it } from "vitest";
import { as, resetDb } from "./helpers.js";
import { pool } from "../src/db.js";

beforeEach(resetDb); // these tests change data, so every test starts from the seed

const statusOf = async (id: number) =>
  (await pool.query("SELECT status, analyst_id FROM incidents WHERE id = $1", [id])).rows[0];

describe("analyst", () => {
  it("can read what their work needs", async () => {
    // (what is hidden from analysts is tested in confidential.test.ts)
    for (const url of ["/api/clients", "/api/assets", "/api/incidents", "/api/vulnerabilities", "/api/reports/my-work"]) {
      expect((await as("analyst1").get(url)).status, url).toBe(200);
    }
  });

  it("can change the status of an incident assigned to them", async () => {
    const res = await as("analyst1").patch("/api/incidents/12/status", { status: "resolved" });
    expect(res.status).toBe(200);
    expect((await statusOf(12)).status).toBe("resolved");
  });

  it("cannot change an incident assigned to someone else (for them it does not exist: 404)", async () => {
    const res = await as("analyst1").patch("/api/incidents/11/status", { status: "resolved" });
    expect(res.status).toBe(404);
    expect((await statusOf(11)).status).toBe("in progress"); // unchanged

    expect((await as("analyst1").patch("/api/incidents/11", { description: "x" })).status).toBe(404);
  });

  it("can edit their own incident but not hand it to someone else", async () => {
    expect((await as("analyst1").patch("/api/incidents/12", { description: "Checked the laptop" })).status).toBe(200);
    const res = await as("analyst1").patch("/api/incidents/12", { analyst_id: 2 });
    expect(res.status).toBe(403);
    expect((await statusOf(12)).analyst_id).toBe(1);
  });

  it("can report an incident", async () => {
    const res = await as("analyst1").post("/api/incidents", { type: "phishing", severity: "low", asset_id: 3 });
    expect(res.status).toBe(201);
  });

  it("can record a scan result and mark it remediated", async () => {
    expect((await as("analyst1").post("/api/detections", { asset_id: 5, vulnerability_id: 1 })).status).toBe(201);
    expect((await as("analyst1").patch("/api/detections/5/1/remediate")).status).toBe(200);
  });

  it.each([
    ["POST", "/api/clients", { name: "New SRL", email: "office@new.ro" }],
    ["PATCH", "/api/clients/1", { name: "Renamed" }],
    ["DELETE", "/api/clients/1", undefined],
    ["POST", "/api/assets", { name: "Server", client_id: 1 }],
    ["DELETE", "/api/assets/1", undefined],
    ["POST", "/api/analysts", { first_name: "A", last_name: "B" }],
    ["DELETE", "/api/analysts/3", undefined],
    ["POST", "/api/vulnerabilities", { cve_code: "CVE-2099-0001", cvss_score: 5 }],
    ["DELETE", "/api/vulnerabilities/6", undefined],
    ["DELETE", "/api/incidents/12", undefined],
    ["DELETE", "/api/detections/1/6", undefined],
  ])("cannot %s %s (admin only)", async (method, url, body) => {
    const api = as("analyst1");
    const res = method === "POST" ? await api.post(url, body) : method === "PATCH" ? await api.patch(url, body) : await api.delete(url);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Only an administrator can do this");
  });

  it("gets 404, not 403, for an incident that does not exist", async () => {
    expect((await as("analyst1").patch("/api/incidents/999999/status", { status: "resolved" })).status).toBe(404);
  });
});

describe("admin", () => {
  it("can change any incident and reassign it", async () => {
    expect((await as("admin").patch("/api/incidents/11/status", { status: "resolved" })).status).toBe(200);
    expect((await as("admin").patch("/api/incidents/11", { analyst_id: 1 })).status).toBe(200);
    expect(await statusOf(11)).toEqual({ status: "resolved", analyst_id: 1 });
  });

  it("can create, edit and delete a client", async () => {
    const created = await as("admin").post("/api/clients", { name: "Omega SRL", tax_id: "RO99999999", email: "office@omega.ro" });
    expect(created.status).toBe(201);
    const id = created.body.id;
    expect((await as("admin").patch(`/api/clients/${id}`, { phone: "+40 722 999 000" })).body.phone).toBe("+40722999000");
    expect((await as("admin").delete(`/api/clients/${id}`)).status).toBe(204);
    expect((await as("admin").get(`/api/clients/${id}`)).status).toBe(404);
  });
});

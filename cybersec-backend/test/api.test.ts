// The business logic: validation, error codes, search, risk score, reports.
import { beforeEach, describe, expect, it } from "vitest";
import { as, resetDb } from "./helpers.js";

beforeEach(resetDb);
const admin = () => as("admin");

describe("validation and error codes", () => {
  it("400 for a non-numeric id", async () => {
    const res = await admin().get("/api/clients/abc");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Invalid ID/);
  });

  it("404 for a missing record or route", async () => {
    expect((await admin().get("/api/clients/9999")).status).toBe(404);
    expect((await admin().get("/api/nothing-here")).status).toBe(404);
  });

  it("400 with field details for invalid data", async () => {
    const res = await admin().post("/api/clients", { name: "", email: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.details.map((d: { field: string }) => d.field).sort()).toEqual(["email", "name"]);
  });

  it("400 for a CVSS score above 10 and an unknown severity", async () => {
    expect((await admin().post("/api/vulnerabilities", { cve_code: "CVE-2099-1", cvss_score: 11 })).status).toBe(400);
    expect((await admin().post("/api/incidents", { asset_id: 1, severity: "apocalyptic" })).status).toBe(400);
  });

  it("409 for a duplicate tax ID", async () => {
    const res = await admin().post("/api/clients", { name: "Copy", tax_id: "RO12345678", email: "copy@alfa.ro" }); // Firma Alfa's
    expect(res.status).toBe(409);
  });

  it("400 when a referenced record does not exist", async () => {
    const res = await admin().post("/api/assets", { name: "Ghost", client_id: 9999 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Referenced record does not exist");
  });

  it("409 when deleting an analyst who still has incidents", async () => {
    expect((await admin().delete("/api/analysts/1")).status).toBe(409);
  });

  it("409 when a CVE is already recorded on the asset", async () => {
    expect((await admin().post("/api/detections", { asset_id: 1, vulnerability_id: 6 })).status).toBe(409);
  });
});

describe("search", () => {
  it("finds clients by part of the name, case-insensitive", async () => {
    const names = (await admin().get("/api/clients?q=GAMMA")).body.map((c: { name: string }) => c.name);
    expect(names).toEqual(["Clinica Gamma SRL"]);
  });

  it("finds clients by exact tax ID", async () => {
    const res = await admin().get("/api/clients?q=ro23456789");
    expect(res.body.map((c: { name: string }) => c.name)).toEqual(["Beta Logistic SA"]);
  });

  it("finds assets by the start of the IP address", async () => {
    const ips = (await admin().get("/api/assets?ip=192.168.1")).body.map((a: { ip_address: string }) => a.ip_address);
    expect(ips).toEqual(["192.168.1.1", "192.168.1.5", "192.168.1.80"]);
  });

  it("filters incidents by status and analyst", async () => {
    const res = await admin().get("/api/incidents?status=open&analyst_id=1");
    expect(res.body.map((i: { id: number }) => i.id).sort()).toEqual([12, 13]);
  });
});

describe("risk score (client_risk_score)", () => {
  // Seed: sum of the CVSS of the OPEN vulnerabilities on each client's assets
  it("ranks clients by risk", async () => {
    const ranking = (await admin().get("/api/reports/risk")).body.map((c: { name: string; risk_score: number }) => [
      c.name, c.risk_score,
    ]);
    expect(ranking).toEqual([
      ["Clinica Gamma SRL", 27.9],  // 9.8 + 8.1 + 10.0
      ["Beta Logistic SA", 18.6],   // 9.8 + 8.8
      ["Firma Alfa SRL", 14.7],     // 5.9 + 8.8
      ["Delta Retail SRL", 10],     // 10.0
    ]);
  });

  it("drops when a vulnerability is remediated", async () => {
    await admin().patch("/api/detections/8/7/remediate"); // CVE-2024-3400 (10.0) on the clinic firewall
    expect((await admin().get("/api/clients/3/risk")).body).toEqual({ client_id: 3, risk_score: 17.9 });
  });

  it("404 for a client that does not exist", async () => {
    expect((await admin().get("/api/clients/9999/risk")).status).toBe(404);
  });
});

describe("incidents and reports", () => {
  it("rejects an invalid status in the database function too", async () => {
    expect((await admin().patch("/api/incidents/12/status", { status: "closed" })).status).toBe(400);
  });

  it("open-incidents report leaves out resolved incidents", async () => {
    const statuses = (await admin().get("/api/reports/open-incidents")).body.map((i: { status: string }) => i.status);
    expect(statuses.length).toBe(5);
    expect(statuses).not.toContain("resolved");
  });

  it("monthly report counts incidents by severity", async () => {
    const nov = (await admin().get("/api/reports/monthly")).body.find((m: { month: string }) => m.month === "2026-11");
    expect(nov).toEqual({ month: "2026-11", total: 4, low: 1, medium: 2, high: 1, critical: 0 });
  });

  it("a client's history merges incidents and vulnerabilities", async () => {
    const types = new Set((await admin().get("/api/clients/1/history")).body.map((e: { event_type: string }) => e.event_type));
    expect(types).toEqual(new Set(["incident", "vulnerability"]));
  });
});

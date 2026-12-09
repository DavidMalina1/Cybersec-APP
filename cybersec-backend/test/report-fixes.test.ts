// The findings of the data validation audit, one test each, so they cannot come back.
import { beforeEach, describe, expect, it } from "vitest";
import { as, resetDb, USERS } from "./helpers.js";
import { pool } from "../src/db.js";

beforeEach(resetDb);
const admin = () => as("admin");
const analyst = () => as("analyst1");
const NUL = String.fromCharCode(0);

describe("no more 500 errors on odd input", () => {
  it("an ID beyond the database's INTEGER answers 400", async () => {
    expect((await admin().get("/api/clients/2147483648")).status).toBe(400);
    expect((await admin().post("/api/assets", { name: "X", client_id: 2147483648 })).status).toBe(400);
  });

  it("only plain digits are IDs (1e0, 0x1 are refused)", async () => {
    for (const id of ["1e0", "0x1", "01", "-1", "1.0"]) {
      expect((await admin().get(`/api/clients/${id}`)).status, id).toBe(400);
    }
    expect((await admin().get("/api/clients/1")).status).toBe(200);
  });

  it("the NUL character in text or a search answers 400", async () => {
    expect((await admin().post("/api/clients", { name: `Acme${NUL}Evil`, email: "a@acme.ro" })).status).toBe(400);
    expect((await admin().get("/api/clients?q=test%00")).status).toBe(400);
  });
});

describe("cleaner data", () => {
  it("an empty optional field is stored as no value, so two clients without a tax ID are fine", async () => {
    const a = await admin().post("/api/clients", { name: "A", email: "a@a.ro", tax_id: "" });
    const b = await admin().post("/api/clients", { name: "B", email: "b@b.ro", tax_id: "   " });
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body.tax_id).toBeNull();
  });

  it("tax IDs and client emails are unique regardless of capitals", async () => {
    const res = await admin().post("/api/clients", { name: "Copy", email: "x@x.ro", tax_id: "ro12345678" });
    expect(res.status).toBe(409);
    expect((await admin().post("/api/clients", { name: "Copy", email: "CONTACT@alfa.ro" })).status).toBe(409);
    await expect(pool.query("INSERT INTO clients (name, email) VALUES ('Copy', 'CONTACT@ALFA.RO')")).rejects.toThrow();
  });

  it("CVE codes must look like CVE-2021-44228, in capitals, and are not duplicated", async () => {
    const cve = (cve_code: string, cvss_score = 5) => admin().post("/api/vulnerabilities", { cve_code, cvss_score });
    expect((await cve("../../evil")).status).toBe(400);
    expect((await cve("cve-2021-44228")).status).toBe(409); // = CVE-2021-44228, already in the catalog
    const created = await cve(" cve-2025-12345 ");
    expect(created.body.cve_code).toBe("CVE-2025-12345");
  });

  it("a CVSS score has one decimal", async () => {
    expect((await admin().post("/api/vulnerabilities", { cve_code: "CVE-2025-1111", cvss_score: 7.56 })).status).toBe(400);
    expect((await admin().post("/api/vulnerabilities", { cve_code: "CVE-2025-1111", cvss_score: 7.5 })).status).toBe(201);
  });

  it("an IP address is trimmed, and must be one machine, not a subnet", async () => {
    const res = await admin().post("/api/assets", { name: "PC", client_id: 1, ip_address: " 192.168.1.55 " });
    expect(res.status).toBe(201);
    expect(res.body.ip_address).toBe("192.168.1.55");
    await expect(pool.query("INSERT INTO assets (name, client_id, ip_address) VALUES ('Net', 1, '192.168.1.0/24')")).rejects.toThrow();
  });

  it("the database refuses empty names and an admin linked to an analyst", async () => {
    await expect(pool.query("INSERT INTO clients (name, email) VALUES ('   ', 'z@z.ro')")).rejects.toThrow();
    await expect(pool.query(`UPDATE user_roles SET analyst_id = 3 WHERE user_id = '${USERS.admin.id}'`)).rejects.toThrow();
  });

  it("set_incident_status(id, NULL) gives the clear 'Invalid status' error", async () => {
    await expect(pool.query("SELECT set_incident_status(12, NULL)")).rejects.toThrow(/Invalid status/);
  });

  it("a scan date of tomorrow (anywhere on Earth) is refused", async () => {
    const tomorrow = new Date(Date.now() + 38 * 3600_000).toISOString().slice(0, 10);
    const res = await admin().post("/api/detections", { asset_id: 1, vulnerability_id: 7, detected_on: tomorrow });
    expect(res.status).toBe(400);
  });

  it("a client's history keeps an incident's description when it has no type", async () => {
    await admin().post("/api/incidents", { asset_id: 1, type: null, description: "Suspicious outbound beacon" });
    const history = (await admin().get("/api/clients/1/history")).body;
    expect(history.some((e: { details: string | null }) => e.details === "Incident: Suspicious outbound beacon")).toBe(true);
  });

  it("a client's assets carry the client's name (for the CSV export)", async () => {
    expect((await admin().get("/api/clients/1/assets")).body[0].client).toBe("Firma Alfa SRL");
  });
});

describe("deleting a login that appears in the audit log", () => {
  it("works; the log keeps the email, and an analyst still sees only 'a colleague'", async () => {
    await admin().patch("/api/incidents/14", { description: "Checked" });
    await pool.query("DELETE FROM auth.users WHERE id = $1", [USERS.admin.id]); // failed before with 42501
    const [last] = (await pool.query("SELECT changed_by, changed_by_email FROM incident_events WHERE incident_id = 14 ORDER BY id DESC LIMIT 1")).rows;
    expect(last).toEqual({ changed_by: null, changed_by_email: "admin@test.local" });
    expect((await analyst().get("/api/incidents/14/history")).body.at(-1).changed_by_email).toBe("a colleague");
    // anything else in the log still cannot be changed
    await expect(pool.query("UPDATE incident_events SET action = 'x'")).rejects.toThrow(/append-only/);
  });
});

describe("filters", () => {
  it("incidents can be filtered to the unassigned ones", async () => {
    const rows = (await admin().get("/api/incidents?analyst_id=none")).body;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((i: { analyst_id: number | null }) => i.analyst_id === null)).toBe(true);
  });

  it("the activity log can be searched by part of an email", async () => {
    await admin().patch("/api/incidents/14", { description: "Checked" });
    expect((await admin().get("/api/audit?user=admin@")).body.length).toBeGreaterThan(0);
    expect((await admin().get("/api/audit?user=%25")).body).toEqual([]); // % is a letter, not "anything"
  });

  it("an analyst's name search treats % literally", async () => {
    expect((await analyst().get("/api/clients?q=%25")).body).toEqual([]);
  });
});

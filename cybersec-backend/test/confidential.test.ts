// What analysts may NOT see (admins see everything):
//  - clients' contact details (tax ID, phone, email);
//  - colleagues' personal data (email addresses, also in incident history);
//  - other analysts' incidents (need-to-know: their own + unassigned);
//  - risk scores and reports.
// Seed data: analyst1 = Andrei (analyst 1): incidents 12, 13 open + resolved ones; analyst2 = Maria
// (analyst 2): 10, 11 in progress; 14 is unassigned.
import { beforeEach, describe, expect, it } from "vitest";
import { as, resetDb } from "./helpers.js";

beforeEach(resetDb);
const analyst = () => as("analyst1");
const admin = () => as("admin");
const ids = (rows: { id: number }[]) => rows.map((r) => r.id).sort((a, b) => a - b);

describe("clients' contact details", () => {
  it("analysts get only id and name, in the list and for one client", async () => {
    const list = (await analyst().get("/api/clients")).body;
    expect(Object.keys(list[0]).sort()).toEqual(["id", "name"]);
    expect(Object.keys((await analyst().get("/api/clients/1")).body).sort()).toEqual(["id", "name"]);
  });

  it("admins still get everything", async () => {
    expect((await admin().get("/api/clients/1")).body).toMatchObject({ tax_id: "RO12345678", email: "contact@alfa.ro" });
  });

  it("an analyst can search by name, but a tax ID finds nothing (it would reveal whose it is)", async () => {
    expect((await analyst().get("/api/clients?q=alfa")).body).toEqual([{ id: 1, name: "Firma Alfa SRL" }]);
    expect((await analyst().get("/api/clients?q=RO12345678")).body).toEqual([]);
    expect((await admin().get("/api/clients?q=RO12345678")).body).toHaveLength(1);
  });
});

describe("colleagues' personal data", () => {
  it("an analyst sees their own email and their colleagues' names, but not their emails", async () => {
    const team = (await analyst().get("/api/analysts")).body;
    const andrei = team.find((a: { id: number }) => a.id === 1);
    const maria = team.find((a: { id: number }) => a.id === 2);
    expect(andrei.email).toBe("andrei.popescu@cybersec.ro");
    expect(maria).toMatchObject({ first_name: "Maria", email: null });
    expect((await analyst().get("/api/analysts/2")).body.email).toBeNull();
    expect((await admin().get("/api/analysts/2")).body.email).toBe("maria.ionescu@cybersec.ro");
  });

  it("in incident history, other people's emails become 'a colleague'; their own stays", async () => {
    await admin().patch("/api/incidents/14", { description: "Checked by the admin" });
    await analyst().post("/api/incidents", { asset_id: 2, analyst_id: 1, description: "Mine" });
    const history = (await analyst().get("/api/incidents/14/history")).body;
    expect(history.at(-1).changed_by_email).toBe("a colleague");
    expect((await admin().get("/api/incidents/14/history")).body.at(-1).changed_by_email).toBe("admin@test.local");

    const mine = (await analyst().get("/api/incidents?limit=1")).body[0];
    const own = (await analyst().get(`/api/incidents/${mine.id}/history`)).body;
    expect(own[0].changed_by_email).toBe("andrei@test.local");
  });
});

describe("other analysts' incidents (need-to-know)", () => {
  it("the list shows an analyst only their own and unassigned incidents", async () => {
    const mine = (await analyst().get("/api/incidents")).body;
    expect(mine.every((i: { analyst_id: number | null }) => i.analyst_id === 1 || i.analyst_id === null)).toBe(true);
    expect(ids(mine)).toContain(14); // unassigned
    expect(ids(mine)).not.toContain(10); // Maria's
    expect((await admin().get("/api/incidents")).headers["x-total-count"]).toBe("14");
  });

  it("someone else's incident does not exist for them: 404, also its history", async () => {
    expect((await analyst().get("/api/incidents/10")).status).toBe(404);
    expect((await analyst().get("/api/incidents/10/history")).status).toBe(404);
    expect((await analyst().get("/api/incidents/14")).status).toBe(200);
  });

  it("the unresolved list and a client's history leave out colleagues' incidents", async () => {
    expect(ids((await analyst().get("/api/reports/open-incidents")).body)).toEqual([12, 13, 14]);
    // Clinica Gamma (client 3) has incidents 4 (Andrei's), 10 and 11 (Maria's); its vulnerabilities stay visible
    const history = (await analyst().get("/api/clients/3/history")).body;
    expect(history.filter((e: { event_type: string }) => e.event_type === "incident")).toHaveLength(1);
    expect((await admin().get("/api/clients/3/history")).body.filter((e: { event_type: string }) => e.event_type === "incident")).toHaveLength(3);
    expect(history.filter((e: { event_type: string }) => e.event_type === "vulnerability").length).toBeGreaterThan(0);
    expect(Object.keys(history[0])).not.toContain("analyst_id");
  });

  it("an analyst cannot open a colleague's list of incidents", async () => {
    expect((await analyst().get("/api/analysts/2/incidents")).status).toBe(403);
    expect((await analyst().get("/api/analysts/1/incidents")).status).toBe(200);
  });

  it("an analyst reports incidents for themselves or unassigned, never for a colleague", async () => {
    expect((await analyst().post("/api/incidents", { asset_id: 1, analyst_id: 2 })).status).toBe(403);
    expect((await analyst().post("/api/incidents", { asset_id: 1, analyst_id: 1 })).status).toBe(201);
    expect((await analyst().post("/api/incidents", { asset_id: 1 })).status).toBe(201);
  });

  it("an unassigned incident is visible but only an admin assigns it", async () => {
    expect((await analyst().patch("/api/incidents/14/status", { status: "resolved" })).status).toBe(403);
  });
});

describe("risk scores and reports", () => {
  it("are for admins only", async () => {
    for (const url of ["/api/reports/risk", "/api/reports/monthly", "/api/reports/workload", "/api/clients/1/risk"]) {
      expect((await analyst().get(url)).status, url).toBe(403);
      expect((await admin().get(url)).status, url).toBe(200);
    }
  });
});

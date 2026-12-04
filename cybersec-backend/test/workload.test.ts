// Deadlines (SLA by severity), "my work" for an analyst, and the team's workload.
// The seed incidents happened in July–November 2026, so the unresolved ones are past their deadline.
import { beforeEach, describe, expect, it } from "vitest";
import { as, resetDb } from "./helpers.js";

beforeEach(resetDb);
const admin = () => as("admin");
const HOUR = 3600_000;
const hoursAgo = (h: number) => new Date(Date.now() - h * HOUR).toISOString();

async function report(severity: string, occurred_at: string, analyst_id: number | null = 1) {
  const res = await admin().post("/api/incidents", { asset_id: 2, severity, occurred_at, analyst_id });
  expect(res.status).toBe(201);
  return (await admin().get(`/api/incidents/${res.body.id}`)).body;
}

describe("deadlines", () => {
  it("are set by the severity: critical 4 h, high 24 h, medium 72 h, low 168 h", async () => {
    const occurred = "2026-12-01T10:00:00.000Z";
    const due = async (severity: string) => (await report(severity, occurred)).due_at;
    expect(await due("critical")).toBe("2026-12-01T14:00:00.000Z");
    expect(await due("high")).toBe("2026-12-02T10:00:00.000Z");
    expect(await due("medium")).toBe("2026-12-04T10:00:00.000Z");
    expect(await due("low")).toBe("2026-12-08T10:00:00.000Z");
  });

  it("an incident is overdue once its deadline has passed, unless it is resolved", async () => {
    expect((await report("critical", hoursAgo(1))).overdue).toBe(false);
    expect((await report("critical", hoursAgo(5))).overdue).toBe(true);
    const resolved = (await admin().get("/api/incidents/1")).body; // resolved in July
    expect(resolved.overdue).toBe(false);
  });

  it("changing the severity moves the deadline", async () => {
    const i = await report("low", hoursAgo(10));
    expect(i.overdue).toBe(false);
    await admin().patch(`/api/incidents/${i.id}`, { severity: "critical" });
    expect((await admin().get(`/api/incidents/${i.id}`)).body.overdue).toBe(true);
  });

  it("the unresolved-incidents report lists the most urgent deadline first", async () => {
    const ids = (await admin().get("/api/reports/open-incidents")).body.map((i: { id: number }) => i.id);
    expect(ids).toEqual([10, 11, 12, 13, 14]); // critical 24 Oct, high 2 Nov, medium 5 and 7 Nov, low 8 Nov
  });
});

describe("GET /api/reports/my-work", () => {
  it("gives the analyst their counts and their unresolved incidents, by deadline", async () => {
    const { status, body } = await as("analyst1").get("/api/reports/my-work");
    expect(status).toBe(200);
    expect(body.counts).toEqual({ open: 2, in_progress: 0, overdue: 2, due_soon: 0, resolved_30d: 0 });
    expect(body.queue.map((i: { id: number }) => i.id)).toEqual([12, 13]);
    expect(body.queue[0]).toMatchObject({ client: "Firma Alfa SRL", overdue: true, due_at: expect.any(String) });
  });

  it("counts what is due within 24 hours and what they resolved in the last 30 days", async () => {
    await report("high", hoursAgo(2)); // due in 22 h
    await as("analyst1").patch("/api/incidents/12/status", { status: "resolved" });
    const { counts } = (await as("analyst1").get("/api/reports/my-work")).body;
    expect(counts).toMatchObject({ open: 2, due_soon: 1, overdue: 1, resolved_30d: 1 });
  });

  it("only shows the caller's own work", async () => {
    const { body } = await as("analyst2").get("/api/reports/my-work");
    expect(body.counts).toMatchObject({ in_progress: 2, overdue: 2 });
    expect(body.queue.map((i: { id: number }) => i.id)).toEqual([10, 11]);
  });

  it("404 for a login that is not linked to an analyst (e.g. an admin)", async () => {
    expect((await admin().get("/api/reports/my-work")).status).toBe(404);
  });
});

describe("GET /api/reports/workload", () => {
  it("one row per analyst, then the unassigned incidents", async () => {
    const rows = (await as("analyst1").get("/api/reports/workload")).body;
    const byName = (name: string | null) => rows.find((r: { analyst: string | null }) => r.analyst === name);
    expect(byName("Andrei Popescu")).toMatchObject({ open: 2, in_progress: 0, overdue: 2 });
    expect(byName("Maria Ionescu")).toMatchObject({ open: 0, in_progress: 2, overdue: 2 });
    expect(rows.at(-1)).toMatchObject({ analyst_id: null, open: 1, overdue: 1 });
    // an analyst with no incidents still appears, with zeros
    expect(rows.filter((r: { analyst_id: number | null }) => r.analyst_id !== null).length).toBeGreaterThanOrEqual(3);
    for (const r of rows) expect(typeof r.open).toBe("number");
  });
});

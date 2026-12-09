// Column types and lists: INET addresses, TIMESTAMPTZ incident times, pagination, the risk view.
import { beforeEach, describe, expect, it } from "vitest";
import { anonymous, as, resetDb } from "./helpers.js";
import { pool } from "../src/db.js";

beforeEach(resetDb);
const admin = () => as("admin");

describe("IP addresses (INET)", () => {
  it("refuses an invalid address and accepts IPv4 and IPv6", async () => {
    for (const ip of ["300.1.1.1", "10.0.0", "not-an-ip", "10.0.0.0/24"]) {
      const res = await admin().post("/api/assets", { name: "X", client_id: 1, ip_address: ip });
      expect(res.status, ip).toBe(400);
    }
    expect((await admin().post("/api/assets", { name: "V6 host", client_id: 1, ip_address: "2001:db8::1" })).status).toBe(201);
  });

  it("the database refuses an invalid address too, even outside the API", async () => {
    await expect(pool.query("UPDATE assets SET ip_address = 'garbage' WHERE id = 1")).rejects.toMatchObject({ code: "22P02" });
  });

  it("searches a whole subnet (CIDR)", async () => {
    const ips = async (q: string) =>
      (await admin().get(`/api/assets?ip=${encodeURIComponent(q)}`)).body.map((a: { ip_address: string }) => a.ip_address);
    expect(await ips("192.168.1.0/24")).toEqual(["192.168.1.1", "192.168.1.5", "192.168.1.80"]);
    expect(await ips("10.0.0.0/8")).toEqual(["10.0.0.10", "10.0.0.51", "10.10.0.2"]);
    expect(await ips("172.16.0.0/30")).toEqual(["172.16.0.1"]); // .20 is outside a /30
  });

  it("still searches by the beginning of an address", async () => {
    const res = await admin().get("/api/assets?ip=172.16");
    expect(res.body.map((a: { ip_address: string }) => a.ip_address)).toEqual(["172.16.0.1", "172.16.0.20"]);
  });
});

describe("incident times (TIMESTAMPTZ)", () => {
  it("seed times are Romanian local time, returned as exact moments", async () => {
    const { body } = await admin().get("/api/incidents/1");
    expect(body.occurred_at).toBe("2026-07-04T06:15:00.000Z"); // 09:15 in Bucharest (summer time, UTC+3)
  });

  it("stores the moment sent, whatever its time zone", async () => {
    const res = await admin().post("/api/incidents", { asset_id: 1, occurred_at: "2026-11-24T16:30:00+02:00" });
    expect(res.status).toBe(201);
    expect(res.body.occurred_at).toBe("2026-11-24T14:30:00.000Z");
  });

  it("refuses a time without a time zone (ambiguous)", async () => {
    const res = await admin().post("/api/incidents", { asset_id: 1, occurred_at: "2026-11-24 16:30" });
    expect(res.status).toBe(400);
    expect(res.body.details[0].message).toMatch(/time zone/);
  });

  it("the monthly report uses Romanian months: 30 Nov 23:30 UTC is already December in Bucharest", async () => {
    await admin().post("/api/incidents", { asset_id: 1, severity: "critical", occurred_at: "2026-11-30T23:30:00Z" });
    const months = (await admin().get("/api/reports/monthly")).body;
    expect(months.find((m: { month: string }) => m.month === "2026-12")).toMatchObject({ total: 1, critical: 1 });
    expect(months.find((m: { month: string }) => m.month === "2026-11").total).toBe(4); // unchanged
  });
});

describe("pagination", () => {
  it("returns one page and the total in X-Total-Count", async () => {
    const first = await admin().get("/api/clients?limit=2");
    expect(first.body).toHaveLength(2);
    expect(first.headers["x-total-count"]).toBe("4");

    const second = await admin().get("/api/clients?limit=2&offset=2");
    expect(second.body).toHaveLength(2);
    const names = [...first.body, ...second.body].map((c: { name: string }) => c.name);
    expect(new Set(names).size).toBe(4); // no client twice, none missing
  });

  it("works with filters and searches", async () => {
    const res = await admin().get("/api/incidents?status=open&limit=1");
    expect(res.body).toHaveLength(1);
    expect(res.headers["x-total-count"]).toBe("3");
    expect((await admin().get("/api/assets?ip=192.168.1.0/24&limit=1")).headers["x-total-count"]).toBe("3");
  });

  it("past the end: an empty page, the total still right", async () => {
    const res = await admin().get("/api/vulnerabilities?offset=100");
    expect(res.body).toEqual([]);
    expect(res.headers["x-total-count"]).toBe("7");
  });

  it("refuses limits out of range", async () => {
    expect((await admin().get("/api/clients?limit=0")).status).toBe(400);
    expect((await admin().get("/api/clients?limit=5000")).status).toBe(400);
    expect((await admin().get("/api/clients?offset=-1")).status).toBe(400);
  });

  it("the browser may read the total (CORS)", async () => {
    const res = await anonymous().get("/api/health").set("Origin", "http://localhost:5173");
    expect(res.headers["access-control-expose-headers"]).toMatch(/X-Total-Count/i);
  });
});

describe("v_client_risk (one grouped query)", () => {
  it("gives the same score as the client_risk_score function, for every client", async () => {
    await admin().patch("/api/detections/7/2/remediate"); // change the data a little first
    const { rows } = await pool.query(
      "SELECT id, risk_score, client_risk_score(id) AS by_function, asset_count FROM v_client_risk ORDER BY id",
    );
    for (const r of rows) expect(r.risk_score, `client ${r.id}`).toBe(r.by_function);
    expect(rows.map((r) => r.asset_count)).toEqual([3, 3, 2, 2]);
  });

  it("a client with no assets has 0, not NULL", async () => {
    await pool.query("INSERT INTO clients (name, email) VALUES ('Empty SRL', 'office@empty.ro')");
    const empty = (await admin().get("/api/reports/risk")).body.find((c: { name: string }) => c.name === "Empty SRL");
    expect(empty).toMatchObject({ asset_count: 0, open_vulnerabilities: 0, risk_score: 0 });
  });
});

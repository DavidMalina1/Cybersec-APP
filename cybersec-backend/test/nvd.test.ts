// Importing CVEs from the NVD. A fake NVD server answers instead of the real one (NVD_API_URL in vitest.config.ts).
import { createServer, type IncomingMessage, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, resetDb } from "./helpers.js";
import { TEST_NVD_PORT } from "../vitest.config.js";

// What the fake NVD knows, shaped like the real API 2.0 answers
const metric = (score: number, type = "Primary") => ({ type, cvssData: { baseScore: score, version: "3.1" } });
const CVES: Record<string, object> = {
  "CVE-2025-0001": {
    id: "CVE-2025-0001",
    vulnStatus: "Analyzed",
    descriptions: [{ lang: "es", value: "Descripción" }, { lang: "en", value: "Buffer overflow in   ExampleServer." }],
    metrics: { cvssMetricV31: [metric(6.5, "Secondary"), metric(7.2)], cvssMetricV2: [metric(5)] },
  },
  "CVE-2025-0002": { // only a CVSS v4.0 score, and a long description
    id: "CVE-2025-0002",
    descriptions: [{ lang: "en", value: "x".repeat(500) }],
    metrics: { cvssMetricV40: [{ type: "Secondary", cvssData: { baseScore: 9.3, version: "4.0" } }] },
  },
  "CVE-2025-0003": { id: "CVE-2025-0003", vulnStatus: "Awaiting Analysis", descriptions: [], metrics: {} },
  "CVE-2025-0004": { id: "CVE-2025-0004", vulnStatus: "Rejected", descriptions: [], metrics: {} },
  "CVE-2021-44228": {
    id: "CVE-2021-44228",
    descriptions: [{ lang: "en", value: "Apache Log4j2 JNDI features do not protect against attacker controlled LDAP." }],
    metrics: { cvssMetricV31: [metric(10)] },
  },
};

let server: Server;
let mode: "normal" | "rate-limited" | "down" = "normal";
let lastRequest: IncomingMessage | undefined;

beforeAll(async () => {
  server = createServer((req, res) => {
    lastRequest = req;
    if (mode === "rate-limited") return void res.writeHead(403).end();
    if (mode === "down") return void res.writeHead(503).end();
    const id = new URL(req.url ?? "", "http://x").searchParams.get("cveId") ?? "";
    const cve = CVES[id];
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ totalResults: cve ? 1 : 0, vulnerabilities: cve ? [{ cve }] : [] }));
  });
  await new Promise<void>((resolve) => server.listen(TEST_NVD_PORT, resolve));
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(async () => {
  mode = "normal";
  await resetDb();
});

const importCve = (cve_code: string, who: "admin" | "analyst1" = "admin") =>
  as(who).post("/api/vulnerabilities/import", { cve_code });

describe("POST /api/vulnerabilities/import", () => {
  it("adds a new CVE with NVD's own (Primary) CVSS v3.1 score and English description", async () => {
    const res = await importCve("cve-2025-0001"); // lower case is accepted
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      cve_code: "CVE-2025-0001", cvss_score: 7.2, cvss_version: "3.1", imported: "added",
      description: "Buffer overflow in ExampleServer.",
    });
    expect(lastRequest?.url).toBe("/rest/json/cves/2.0?cveId=CVE-2025-0001");
    const list = (await as("admin").get("/api/vulnerabilities")).body;
    expect(list.map((v: { cve_code: string }) => v.cve_code)).toContain("CVE-2025-0001");
  });

  it("refreshes a CVE already in the catalog (200), without a duplicate", async () => {
    const res = await importCve("CVE-2021-44228");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: 1, imported: "updated", description: expect.stringMatching(/^Apache Log4j2/) });
    expect((await as("admin").get("/api/vulnerabilities")).headers["x-total-count"]).toBe("7");
  });

  it("falls back to CVSS v4.0 and shortens a long description to fit the column", async () => {
    const res = await importCve("CVE-2025-0002");
    expect(res.body).toMatchObject({ cvss_score: 9.3, cvss_version: "4.0" });
    expect(res.body.description).toHaveLength(200);
    expect(res.body.description.endsWith("…")).toBe(true);
  });

  it("explains CVEs it cannot import", async () => {
    const unknown = await importCve("CVE-2025-9999");
    expect(unknown.status).toBe(404);
    expect(unknown.body.error).toMatch(/not found in the NVD/);
    const unscored = await importCve("CVE-2025-0003");
    expect(unscored.status).toBe(422);
    expect(unscored.body.error).toMatch(/no CVSS score/);
    expect((await importCve("CVE-2025-0004")).status).toBe(422); // rejected
  });

  it("refuses anything that is not a CVE ID, without calling NVD", async () => {
    lastRequest = undefined;
    for (const bad of ["", "log4shell", "CVE-21-1", "CVE-2021-44228&cveId=x"]) {
      expect((await importCve(bad)).status, bad).toBe(400);
    }
    expect(lastRequest).toBeUndefined();
  });

  it("NVD rate limit -> 503, NVD down -> 502, with a clear message", async () => {
    mode = "rate-limited";
    const limited = await importCve("CVE-2025-0001");
    expect(limited.status).toBe(503);
    expect(limited.body.error).toMatch(/rate limit/);
    mode = "down";
    expect((await importCve("CVE-2025-0001")).status).toBe(502);
  });

  it("is for admins only", async () => {
    expect((await importCve("CVE-2025-0001", "analyst1")).status).toBe(403);
  });
});

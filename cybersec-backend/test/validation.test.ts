// Analyst emails (required, valid, domain exists, unique regardless of capitals) and other input rules.
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { as, resetDb } from "./helpers.js";
import { assertEmailDomainExists, type DnsLookup } from "../src/email.js";

beforeEach(resetDb);
const admin = () => as("admin");
const newAnalyst = (email?: unknown) => ({ first_name: "Ioana", last_name: "Stan", ...(email === undefined ? {} : { email }) });

describe("an analyst's email", () => {
  it("is required", async () => {
    const res = await admin().post("/api/analysts", newAnalyst());
    expect(res.status).toBe(400);
    expect(res.body.details[0]).toMatchObject({ field: "email", message: "Email is required" });
    expect((await admin().post("/api/analysts", newAnalyst(null))).status).toBe(400);
    expect((await admin().post("/api/analysts", newAnalyst(""))).status).toBe(400);
  });

  it("must be a valid address", async () => {
    for (const bad of ["ioana", "ioana@", "@cybersec.ro", "ioana stan@cybersec.ro", "ioana@cybersec"]) {
      expect((await admin().post("/api/analysts", newAnalyst(bad))).status, bad).toBe(400);
    }
  });

  it("is stored trimmed and in lower case", async () => {
    const res = await admin().post("/api/analysts", newAnalyst("  Ioana.Stan@CyberSec.ro "));
    expect(res.status).toBe(201);
    expect(res.body.email).toBe("ioana.stan@cybersec.ro");
  });

  it("is unique regardless of capitals", async () => {
    const res = await admin().post("/api/analysts", newAnalyst("ANDREI.POPESCU@cybersec.ro"));
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Another analyst already has this email address");
  });

  it("cannot be removed from an existing analyst", async () => {
    expect((await admin().patch("/api/analysts/1", { email: null })).status).toBe(400);
    expect((await admin().patch("/api/analysts/1", { email: "not-an-email" })).status).toBe(400);
    expect((await admin().patch("/api/analysts/1", { specialization: "Cloud" })).status).toBe(200);
  });
});

describe("the email domain check (fake DNS)", () => {
  beforeEach(() => vi.stubEnv("EMAIL_DOMAIN_CHECK", "true"));
  afterEach(() => vi.unstubAllEnvs());

  const missing = () => Promise.reject(Object.assign(new Error("not found"), { code: "ENOTFOUND" }));
  const dns = (mx: () => Promise<unknown[]>, a: () => Promise<unknown[]> = missing): DnsLookup => ({ mx, a });

  it("refuses a domain that does not exist, e.g. the typo gmail.con", async () => {
    await expect(assertEmailDomainExists("vasile@gmail.con", dns(missing))).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('"gmail.con" does not exist'),
    });
  });

  it("accepts a domain with mail servers (MX), or with only an address (A)", async () => {
    await expect(assertEmailDomainExists("a@cybersec.ro", dns(async () => [{ exchange: "mx" }]))).resolves.toBeUndefined();
    await expect(assertEmailDomainExists("a@cybersec.ro", dns(missing, async () => ["1.2.3.4"]))).resolves.toBeUndefined();
  });

  it("does not block anyone when DNS itself is unreachable", async () => {
    const timeout = () => Promise.reject(Object.assign(new Error("timeout"), { code: "ETIMEOUT" }));
    await expect(assertEmailDomainExists("a@cybersec.ro", dns(timeout))).resolves.toBeUndefined();
  });
});

describe("other input rules (bugs fixed)", () => {
  it("an IP search can be combined with a client filter", async () => {
    const res = await admin().get("/api/assets?ip=10.0.0.0/8&client_id=1");
    expect(res.body.map((a: { client_id: number }) => a.client_id)).toEqual(res.body.map(() => 1));
    expect(res.body.length).toBeLessThan((await admin().get("/api/assets?ip=10.0.0.0/8")).body.length);
  });

  it("a scan date must be a real calendar day, not in the future", async () => {
    const detect = (detected_on: string) =>
      admin().post("/api/detections", { asset_id: 1, vulnerability_id: 7, detected_on });
    expect((await detect("1")).status).toBe(400);
    expect((await detect("2026-02-30")).status).toBe(400);
    const tomorrowPlus = new Date(Date.now() + 3 * 24 * 3600_000).toISOString().slice(0, 10);
    expect((await detect(tomorrowPlus)).status).toBe(400);
    expect((await detect("2026-11-09")).status).toBe(201);
  });

  it("an incident cannot have happened in the future", async () => {
    const future = new Date(Date.now() + 2 * 3600_000).toISOString();
    const res = await admin().post("/api/incidents", { asset_id: 1, occurred_at: future });
    expect(res.status).toBe(400);
    expect(res.body.details[0].message).toMatch(/future/);
  });
});

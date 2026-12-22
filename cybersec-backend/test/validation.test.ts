// Analyst emails (required, valid, domain exists, unique regardless of capitals) and other input rules.
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { as, resetDb } from "./helpers.js";
import { assertEmailDomainExists, withFallback, type DnsLookup } from "../src/email.js";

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
    await expect(assertEmailDomainExists("a@cybersec.ro", withFallback(dns(timeout), dns(timeout)))).resolves.toBeUndefined();
  });

  it("asks the second DNS server only when the first gives no answer", async () => {
    const refused = () => Promise.reject(Object.assign(new Error(), { code: "ECONNREFUSED" }));
    const found = async () => [{ exchange: "mx" }];
    const noServer = dns(refused, refused);
    await expect(assertEmailDomainExists("a@gmail.con", withFallback(noServer, dns(missing)))).rejects.toMatchObject({ status: 400 });
    await expect(assertEmailDomainExists("a@cybersec.ro", withFallback(noServer, dns(found)))).resolves.toBeUndefined();
    // "No such domain" is an answer: the second server is not asked
    await expect(assertEmailDomainExists("a@gmail.con", withFallback(dns(missing), dns(found)))).rejects.toMatchObject({ status: 400 });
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

describe("a client's contact details", () => {
  const client = (extra: object) => admin().post("/api/clients", { name: "Omega SRL", email: "office@omega.ro", ...extra });

  it("the email is required and must be valid", async () => {
    const res = await admin().post("/api/clients", { name: "Omega SRL" });
    expect(res.status).toBe(400);
    expect(res.body.details[0]).toMatchObject({ field: "email", message: "Email is required" });
    expect((await client({ email: "office@omega" })).status).toBe(400);
    expect((await admin().patch("/api/clients/1", { email: null })).status).toBe(400);
  });

  it("the phone number is stored in international format, without spaces", async () => {
    const res = await client({ phone: "+40 722-000 999" });
    expect(res.status).toBe(201);
    expect(res.body.phone).toBe("+40722000999");
    expect((await client({ email: "a@omega.de", phone: "+49 30 901820" })).body.phone).toBe("+4930901820"); // Berlin
    expect((await client({ email: "b@omega.ro", phone: null })).status).toBe(201); // the phone stays optional
  });

  it("refuses a number without its country code", async () => {
    const res = await client({ phone: "0722000999" });
    expect(res.status).toBe(400);
    expect(res.body.details[0].message).toMatch(/country/);
  });

  it("refuses a number with the wrong number of digits for its country, or letters", async () => {
    for (const bad of ["+40 722 000", "+40 722 000 999 9", "+40 31 41", "sdfds", "+1 555"]) {
      expect((await client({ phone: bad })).status, bad).toBe(400);
    }
    expect((await client({ phone: "+40 722 000" })).body.details[0].message).toBe(
      "Invalid phone number for RO: check the number of digits",
    );
  });
});

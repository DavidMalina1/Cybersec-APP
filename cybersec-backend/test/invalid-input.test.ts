// Unusual invalid input: each case is refused with a clear 4xx, never saved and never a 500.
import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { pool } from "../src/db.js";
import { as, resetDb, token, USERS } from "./helpers.js";

beforeAll(resetDb);
const admin = () => as("admin");
const client = (data: object) => admin().post("/api/clients", { name: "Test SRL", email: "test@firma.ro", ...data });

describe("own role", () => {
  it("cannot be changed or removed by writing the ID in capitals", async () => {
    // The other test IDs have only digits, so this one needs letters
    const original = { ...USERS.admin };
    const id = "ac86f3b1-0b62-4e8e-94f5-00000000abcd";
    await pool.query("INSERT INTO auth.users (id, email) VALUES ($1, 'letters@test.local')", [id]);
    await pool.query("SELECT set_user_role('letters@test.local', 'admin')");
    Object.assign(USERS.admin, { id, email: "letters@test.local" });
    try {
      const url = `/api/users/${id.toUpperCase()}/role`;
      expect((await admin().put(url, { role: "analyst", analyst_id: 3 })).status).toBe(400);
      expect((await admin().delete(url)).status).toBe(400);
      expect((await admin().get("/api/me")).body.role).toBe("admin");
    } finally {
      Object.assign(USERS.admin, original);
      await pool.query("DELETE FROM auth.users WHERE id = $1", [id]);
    }
  });
});

describe("requests that cannot be read", () => {
  it("a broken address gets 400", async () => {
    expect((await admin().get("/api/clients/%ZZ")).status).toBe(400);
  });

  it.each([
    ["charset", { "Content-Type": "application/json; charset=latin1" }],
    ["compression", { "Content-Type": "application/json", "Content-Encoding": "bogus" }],
  ])("an unknown %s gets 415", async (_what, headers) => {
    const res = await request(app)
      .post("/api/clients")
      .set({ Authorization: `Bearer ${await token("admin")}`, ...headers })
      .send("{}");
    expect(res.status).toBe(415);
  });
});

describe("dates", () => {
  const incident = (occurred_at: string) => admin().post("/api/incidents", { asset_id: 1, severity: "low", occurred_at });

  it.each(["0000-01-01T00:00:00Z", "0001-01-01T00:00:00Z", "1999-12-31T23:59:59Z", "2026-01-01T10:00:00+16:00"])(
    "an incident at %s is refused",
    async (moment) => expect((await incident(moment)).status).toBe(400),
  );

  it.each(["0000-01-01", "0001-01-01", "1999-12-31"])("a scan on %s is refused", async (detected_on) => {
    expect((await admin().post("/api/detections", { asset_id: 1, vulnerability_id: 3, detected_on })).status).toBe(400);
  });

  it("an old but possible date is accepted", async () => {
    expect((await incident("2000-01-01T00:00:00Z")).status).toBe(201);
  });
});

describe("text that shows nothing", () => {
  it.each([["zero-width space", "\u200B"], ["soft hyphen", "\u00AD"], ["blank Hangul", "\u3164"], ["blank Braille", "\u2800"]])(
    "a name made of a %s is refused",
    async (_what, name) => {
      const res = await client({ name });
      expect(res.status).toBe(400);
      expect(res.body.details[0]).toMatchObject({ field: "name", message: "Required" });
    },
  );

  it("an optional field like that is stored as no value", async () => {
    const res = await client({ name: "No Tax ID SRL", email: "fara@firma.ro", tax_id: "\u00AD" });
    expect(res.status).toBe(201);
    expect(res.body.tax_id).toBeNull();
  });
});

describe("phone numbers followed by something else", () => {
  it.each(["+40 722 000 111 abc", "+40 722 000 111;ext=5", "+40 722 000 111 😀", "+40722000111\u0000", "+40 722 000 111'; --"])(
    "%j is refused",
    async (phone) => expect((await client({ phone })).status).toBe(400),
  );

  it("the usual separators are still accepted", async () => {
    const res = await client({ name: "Telefon SRL", email: "telefon@firma.ro", phone: "+40 (722) 000-111" });
    expect(res.body.phone).toBe("+40722000111");
  });
});

describe("CVE codes that cannot exist", () => {
  it.each(["CVE-0000-0000", "CVE-1998-0001", "CVE-9999-9999", "CVE-2021-0000"])("%s is refused", async (cve_code) => {
    expect((await admin().post("/api/vulnerabilities", { cve_code, cvss_score: 5 })).status).toBe(400);
  });

  it("the first year of the list is accepted", async () => {
    expect((await admin().post("/api/vulnerabilities", { cve_code: "CVE-1999-0001", cvss_score: 5 })).status).toBe(201);
  });
});

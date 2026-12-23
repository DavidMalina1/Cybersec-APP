import { z } from "zod";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";

// The validation rules mirror the database constraints,
// so the user gets a clear message before the request even reaches Postgres.

// Text never contains the NUL character (Postgres refuses it; it is also a classic injection trick)
const noNul = (s: string) => !s.includes(String.fromCharCode(0));
// Only spaces or characters that show nothing (zero-width space, soft hyphen, blank Hangul and Braille…)
const looksEmpty = (s: string) => !s.replace(/[\p{C}\p{Z}\u115F\u1160\u2800\u3164\uFFA0]/gu, "");
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((s) => !looksEmpty(s), "Required")
    .refine(noNul, "The text contains an invalid character");
// An optional text: one that looks empty is stored as "no value" (NULL), not as "" (which would also
// count as a duplicate in a unique column such as the tax ID)
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(noNul, "The text contains an invalid character")
    .transform((s) => (looksEmpty(s) ? null : s))
    .nullish();
// A row's ID: a positive whole number that fits the database's INTEGER
export const dbId = z.number().int().positive().max(2_147_483_647);
/** The same, from the query string, where everything is text: ?client_id=3 */
export const queryId = z.coerce.number().pipe(dbId);

/** A CVE code, e.g. CVE-2021-44228 (small letters are accepted and stored as capitals). */
export const cveCode = z
  .string()
  .trim()
  .toUpperCase()
  .pipe(z.string().regex(/^CVE-\d{4}-\d{4,}$/, "Invalid CVE code (format: CVE-2021-44228)").max(20))
  .refine((code) => {
    const [, year, number] = code.split("-").map(Number);
    return year >= 1999 && year <= new Date().getFullYear() + 1 && number > 0; // the CVE list starts in 1999
  }, "This CVE code cannot exist: check the year and the number");

// Older dates are typing mistakes (year 0001, 0206…) and would distort the monthly report
const EARLIEST_DATE = "2000-01-01";
const TOO_OLD = `The date cannot be before ${EARLIEST_DATE}`;

// An exact moment with its time zone, e.g. 2026-11-24T14:30:00.000Z or 2026-11-24T16:30:00+02:00
// (a time without a zone would be ambiguous: Romanian time? UTC?)
const momentString = z.iso.datetime({
  offset: true,
  error: "Invalid date-time: include the time zone, e.g. 2026-11-24T16:30:00+02:00",
});

// An IPv4 or IPv6 address of one machine (the database stores it as INET)
const ipAddress = z
  .string()
  .trim()
  .pipe(z.union([z.ipv4(), z.ipv6()], { error: "Invalid IP address (e.g. 192.168.1.10)" }));

// A calendar day, not in the future (a scan cannot have found something tomorrow).
// "Today" is taken where the day starts first (UTC+14), so no user anywhere is refused today's date.
const latestToday = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const dateString = z.iso
  .date({ error: "Invalid date (format: 2026-11-09)" })
  .refine((s) => s >= EARLIEST_DATE, TOO_OLD)
  .refine((s) => s <= latestToday(), "The date cannot be in the future");

// An email address: trimmed, lower case (Maria@x.ro = maria@x.ro), in a valid format.
// Whether its domain exists is checked separately (src/email.ts), since that needs the network.
const emailAddress = z
  .string({ error: "Email is required" })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Invalid email address (e.g. maria.ionescu@cybersec.ro)" }).max(100));

// A phone number in international format, with its country code (+40 722 000 111).
// It must be a real number for that country (right length and prefixes), and is stored
// without spaces (E.164: +40722000111), so the same number is always written the same way.
const phoneNumber = z
  .string()
  .trim()
  .transform((s, ctx) => {
    const phone = parsePhoneNumberFromString(s);
    if (!s.startsWith("+") || !phone) {
      ctx.addIssue({ code: "custom", message: "Choose the country and enter the phone number (e.g. +40 722 000 111)" });
      return z.NEVER;
    }
    // The library ignores any text after the number ("+40 722 000 111 abc")
    if (!/^\+[\d\s().\/-]+$/.test(s)) {
      ctx.addIssue({ code: "custom", message: "A phone number has only digits" });
      return z.NEVER;
    }
    // "+40 0314151": the library drops the 0 and reads another number; every digit typed must be kept
    const digits = s.replace(/\D/g, "");
    if (!phone.isValid() || digits !== phone.number.slice(1)) {
      const country = phone.country ? ` for ${phone.country}` : "";
      ctx.addIssue({ code: "custom", message: `Invalid phone number${country}: check the number of digits` });
      return z.NEVER;
    }
    return phone.number; // E.164
  });

export const SEVERITIES = ["low", "medium", "high", "critical"] as const;
export const INCIDENT_STATUSES = ["open", "in progress", "resolved"] as const;
export const DETECTION_STATUSES = ["open", "remediated"] as const;

export const clientSchema = z.object({
  name: text(100),
  tax_id: optionalText(15).transform((s) => s?.toUpperCase() ?? s), // ro123 = RO123
  phone: phoneNumber.nullish(),
  email: emailAddress, // required: every client must be reachable
});

export const analystSchema = z.object({
  last_name: text(50),
  first_name: text(50),
  email: emailAddress, // required: every analyst must be reachable
  specialization: optionalText(50),
});

export const vulnerabilitySchema = z.object({
  cve_code: cveCode,
  description: optionalText(200),
  // One decimal, as CVSS scores are published (7.56 would be silently rounded by the database)
  cvss_score: z
    .number()
    .min(0)
    .max(10)
    .refine((n) => Math.abs(n * 10 - Math.round(n * 10)) < 1e-9, "The CVSS score has one decimal (e.g. 7.5)"),
});

export const assetSchema = z.object({
  name: text(100),
  type: optionalText(30),
  ip_address: ipAddress.nullish(),
  operating_system: optionalText(50),
  client_id: dbId,
});

export const incidentSchema = z.object({
  occurred_at: momentString
    .refine((s) => Date.parse(s) >= Date.parse(EARLIEST_DATE), TOO_OLD)
    .refine((s) => Date.parse(s) <= Date.now() + 5 * 60_000, "The incident cannot have happened in the future")
    .optional(),
  type: optionalText(50),
  description: optionalText(5000),
  severity: z.enum(SEVERITIES).nullish(),
  status: z.enum(INCIDENT_STATUSES).optional(),
  asset_id: dbId,
  analyst_id: dbId.nullish(),
});

export const statusSchema = z.object({ status: z.enum(INCIDENT_STATUSES) });

export const detectionSchema = z.object({
  asset_id: dbId,
  vulnerability_id: dbId,
  detected_on: dateString.optional(),
  status: z.enum(DETECTION_STATUSES).optional(),
});

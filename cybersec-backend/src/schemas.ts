import { z } from "zod";

// The validation rules mirror the database constraints,
// so the user gets a clear message before the request even reaches Postgres.

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).nullish();
// An exact moment with its time zone, e.g. 2026-11-24T14:30:00.000Z or 2026-11-24T16:30:00+02:00
// (a time without a zone would be ambiguous: Romanian time? UTC?)
const momentString = z.iso.datetime({
  offset: true,
  error: "Invalid date-time: include the time zone, e.g. 2026-11-24T16:30:00+02:00",
});

// An IPv4 or IPv6 address of one machine (the database stores it as INET)
const ipAddress = z.union([z.ipv4(), z.ipv6()], { error: "Invalid IP address (e.g. 192.168.1.10)" });

// A calendar day, not in the future (a scan cannot have found something tomorrow).
// One day of slack, so a user ahead of UTC (e.g. Romania after midnight) is not refused.
const dateString = z.iso
  .date({ error: "Invalid date (format: 2026-11-09)" })
  .refine((s) => Date.parse(s) <= Date.now() + 24 * 3600_000, "The date cannot be in the future");

// An email address: trimmed, lower case (Maria@x.ro = maria@x.ro), in a valid format.
// Whether its domain exists is checked separately (src/email.ts), since that needs the network.
const emailAddress = z
  .string({ error: "Email is required" })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Invalid email address (e.g. maria.ionescu@cybersec.ro)" }).max(100));

export const SEVERITIES = ["low", "medium", "high", "critical"] as const;
export const INCIDENT_STATUSES = ["open", "in progress", "resolved"] as const;
export const DETECTION_STATUSES = ["open", "remediated"] as const;

export const clientSchema = z.object({
  name: text(100),
  tax_id: optionalText(15),
  phone: optionalText(20),
  email: emailAddress.nullish(),
});

export const analystSchema = z.object({
  last_name: text(50),
  first_name: text(50),
  email: emailAddress, // required: every analyst must be reachable
  specialization: optionalText(50),
});

export const vulnerabilitySchema = z.object({
  cve_code: text(20),
  description: optionalText(200),
  cvss_score: z.number().min(0).max(10),
});

export const assetSchema = z.object({
  name: text(100),
  type: optionalText(30),
  ip_address: ipAddress.nullish(),
  operating_system: optionalText(50),
  client_id: z.number().int().positive(),
});

export const incidentSchema = z.object({
  occurred_at: momentString
    .refine((s) => Date.parse(s) <= Date.now() + 5 * 60_000, "The incident cannot have happened in the future")
    .optional(),
  type: optionalText(50),
  description: z.string().trim().max(5000).nullish(),
  severity: z.enum(SEVERITIES).nullish(),
  status: z.enum(INCIDENT_STATUSES).optional(),
  asset_id: z.number().int().positive(),
  analyst_id: z.number().int().positive().nullish(),
});

export const statusSchema = z.object({ status: z.enum(INCIDENT_STATUSES) });

export const detectionSchema = z.object({
  asset_id: z.number().int().positive(),
  vulnerability_id: z.number().int().positive(),
  detected_on: dateString.optional(),
  status: z.enum(DETECTION_STATUSES).optional(),
});

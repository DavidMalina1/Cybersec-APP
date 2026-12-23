import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

/** An error with an HTTP status code, thrown from routes (e.g. 404 when a row does not exist). */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const notFound = (what: string) => new HttpError(404, `${what} not found`);

/** Reads and validates an :id from the URL. */
export const idParam = (value: unknown) => {
  // Only plain digits: "1e0", "0x1" or " 1" are not IDs. The database's INTEGER ends at 2,147,483,647.
  const id = /^[1-9][0-9]{0,9}$/.test(String(value)) ? Number(value) : NaN;
  if (!(id <= 2_147_483_647)) throw new HttpError(400, `Invalid ID: "${value}" (must be a positive whole number)`);
  return id;
};

// Postgres error codes we translate into clear HTTP responses.
const PG_ERRORS: Record<string, { status: number; message: string }> = {
  "23505": { status: 409, message: "A record with this unique value already exists" },
  "23503": { status: 409, message: "This record is used elsewhere and cannot be deleted" },
  "23514": { status: 400, message: "The value breaks a CHECK constraint" },
  "23502": { status: 400, message: "A required field is missing" },
  "22P02": { status: 400, message: "Invalid format for a field" },
  "22003": { status: 400, message: "A number is out of range" },
  "22008": { status: 400, message: "A date or time is out of range" },
  "22009": { status: 400, message: "Invalid time zone" },
  "22P05": { status: 400, message: "The text contains an invalid character" },
  "22021": { status: 400, message: "The text contains an invalid character" },
  "22001": { status: 400, message: "A value is too long" },
};

// Messages for specific database rules, clearer than the generic ones above
const CONSTRAINT_ERRORS: Record<string, { status: number; message: string }> = {
  analysts_email_check: { status: 400, message: "Every analyst needs a valid email address. Add one first." },
  analysts_email_key: { status: 409, message: "Another analyst already has this email address" },
  clients_email_check: { status: 400, message: "Every client needs a valid email address. Add one first." },
  clients_phone_check: { status: 400, message: "The phone number needs its country code, e.g. +40 722 000 111" },
  clients_email_key: { status: 409, message: "Another client already has this email address" },
  clients_tax_id_key: { status: 409, message: "Another client already has this tax ID" },
  clients_name_check: { status: 400, message: "The name cannot be empty" },
  analysts_name_check: { status: 400, message: "The name cannot be empty" },
  assets_name_check: { status: 400, message: "The name cannot be empty" },
  assets_ip_address_check: { status: 400, message: "Enter one machine's IP address, not a subnet" },
  vulnerabilities_cve_code_check: { status: 400, message: "Invalid CVE code (format: CVE-2021-44228)" },
  vulnerabilities_cve_code_key: { status: 409, message: "This CVE is already in the catalog" },
  detected_vulnerabilities_pkey: { status: 409, message: "This CVE is already recorded on this asset" },
  user_roles_analyst_id_key: { status: 409, message: "This analyst is already linked to another login" },
  user_roles_admin_check: { status: 400, message: "An administrator is not linked to an analyst" },
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  // The request body itself is broken: invalid JSON (400) or too large (413)
  if (err?.type === "entity.parse.failed") {
    res.status(400).json({ error: "The request body is not valid JSON" });
    return;
  }
  if (err?.type === "entity.too.large") {
    res.status(413).json({ error: "The request body is too large" });
    return;
  }
  // Any other request Express cannot read: a broken address ("/clients/%ZZ"), an unknown charset or compression
  if (err?.status >= 400 && err?.status < 500) {
    res.status(err.status).json({ error: "The request could not be read: check its address and headers" });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Invalid data",
      details: err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
    return;
  }
  // Errors raised by our PL/pgSQL functions (RAISE EXCEPTION): "does not exist" uses the
  // no_data_found code (P0002) -> 404; every other rule they enforce keeps the default P0001 -> 400.
  if (err?.code === "P0002") {
    res.status(404).json({ error: err.message });
    return;
  }
  if (err?.code === "P0001") {
    res.status(400).json({ error: err.message });
    return;
  }
  // Foreign key: on INSERT/UPDATE the referenced row is missing (400); on DELETE the row is still in use (409).
  if (err?.code === "23503" && /is not present/.test(err.detail ?? "")) {
    res.status(400).json({ error: "Referenced record does not exist", detail: err.detail });
    return;
  }
  const byConstraint = err?.constraint && CONSTRAINT_ERRORS[err.constraint];
  if (byConstraint) {
    res.status(byConstraint.status).json({ error: byConstraint.message });
    return;
  }
  const known = err?.code && PG_ERRORS[err.code];
  if (known) {
    res.status(known.status).json({ error: known.message, detail: err.detail ?? err.constraint });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
};

export const notFoundRoute: RequestHandler = (req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.path} does not exist` });
};

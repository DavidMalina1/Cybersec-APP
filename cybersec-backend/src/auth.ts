import "dotenv/config";
import type { Request, RequestHandler } from "express";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { HttpError } from "./errors.js";
import { actingUser, query } from "./db.js";

// Authentication with Supabase Auth.
// The frontend logs the user in through Supabase and sends the access token on every request:
//   Authorization: Bearer <token>
// We check the token's signature with Supabase's PUBLIC keys (JWKS), so the backend needs no secret.

const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, "");
if (!supabaseUrl) {
  throw new Error("SUPABASE_URL is missing. Copy .env.example to .env and fill it in.");
}

const issuer = `${supabaseUrl}/auth/v1`;
// jose downloads the keys once, caches them and refreshes them when Supabase rotates them.
const jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));

export type Role = "admin" | "analyst";

export interface AuthUser {
  id: string;
  email?: string;
  /** From the user_roles table; null = logged in, but no access granted yet */
  role: Role | null;
  /** For analysts: their row in the analysts table */
  analyst_id: number | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Rejects requests without a valid Supabase access token (401) and puts the user on req.user. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new HttpError(401, "Not logged in");

  let payload: JWTPayload & { email?: string };
  try {
    ({ payload } = await jwtVerify(match[1], jwks, { issuer, audience: "authenticated" }));
  } catch {
    // Expired, forged, or issued by another project: all treated the same way.
    throw new HttpError(401, "Session expired or invalid. Log in again.");
  }

  // The role is read from the database on every request, so a change applies immediately.
  const [row] = await query<{ role: Role; analyst_id: number | null }>(
    "SELECT role, analyst_id FROM user_roles WHERE user_id = $1",
    [payload.sub],
  );
  req.user = { id: payload.sub!, email: payload.email, role: row?.role ?? null, analyst_id: row?.analyst_id ?? null };

  // Write requests: every query from here on records this user in the audit log (see db.ts)
  if (req.method === "GET" || req.method === "HEAD") return next();
  actingUser.run({ id: req.user.id, email: req.user.email }, next);
};

/** Lets the request through only if the user has one of the given roles (otherwise 403). */
export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    const role = req.user?.role;
    if (!role) throw new HttpError(403, "Your account has no role yet. Ask an administrator for access.");
    if (!roles.includes(role)) throw new HttpError(403, "Only an administrator can do this");
    next();
  };

/** Shortcut for the routes that change the client base, the catalog and the team. */
export const adminOnly = requireRole("admin");

/**
 * Need-to-know (analysts): which incidents the caller may see.
 * null = every incident (admins); otherwise the analyst's id, and the caller sees the incidents
 * assigned to that analyst plus the unassigned ones. Use with INCIDENT_SCOPE in SQL.
 */
export const incidentScope = (req: Request): number | null =>
  req.user?.role === "admin" ? null : (req.user?.analyst_id ?? -1);

/** SQL condition for incidentScope; "$n" is the scope parameter, "i" the incident row. */
export const INCIDENT_SCOPE = (n: number, alias = "i") =>
  `($${n}::int IS NULL OR ${alias}.analyst_id = $${n} OR ${alias}.analyst_id IS NULL)`;

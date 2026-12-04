import "dotenv/config";
import type { RequestHandler } from "express";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { HttpError } from "./errors.js";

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

export interface AuthUser {
  id: string;
  email?: string;
  role?: string; // app role, from app_metadata.role (set by an admin, the user cannot change it)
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

  let payload: JWTPayload & { email?: string; app_metadata?: { role?: string } };
  try {
    ({ payload } = await jwtVerify(match[1], jwks, { issuer, audience: "authenticated" }));
  } catch {
    // Expired, forged, or issued by another project: all treated the same way.
    throw new HttpError(401, "Session expired or invalid. Log in again.");
  }

  req.user = { id: payload.sub!, email: payload.email, role: payload.app_metadata?.role };
  next();
};

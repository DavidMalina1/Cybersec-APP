import { rateLimit } from "express-rate-limit";

// Rate limits: they slow down brute force, scraping and a stolen session mass-changing data.
// The counts live in memory, which is right for a single server; several servers would need a shared store.

const perMinute = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

const common = {
  windowMs: 60_000,
  standardHeaders: "draft-8" as const, // tells clients their remaining quota (RateLimit header)
  legacyHeaders: false,
};

/** Every /api request, counted per IP address. */
export function requestLimiter(limit = perMinute("RATE_LIMIT_PER_MINUTE", 300)) {
  return rateLimit({
    ...common,
    limit,
    message: { error: "Too many requests. Wait a minute and try again." },
  });
}

/**
 * Write requests (POST / PATCH / DELETE), counted per logged-in user rather than per IP,
 * so one account cannot change data in bulk even from several addresses. Mount after requireAuth.
 */
export function writeLimiter(limit = perMinute("RATE_LIMIT_WRITES_PER_MINUTE", 60)) {
  return rateLimit({
    ...common,
    limit,
    skip: (req) => req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS",
    keyGenerator: (req) => `user:${req.user?.id}`,
    message: { error: "Too many changes in a short time. Wait a minute and try again." },
  });
}

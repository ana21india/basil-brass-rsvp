import { timingSafeEqual } from "node:crypto";

/**
 * Decide whether a call to /api/tick may run.
 *  - 503: no CRON_SECRET is configured, so the endpoint stays closed (never open by default)
 *  - 401: header missing, not "Bearer <token>", or the token is wrong
 *  - 200: the exact secret
 */
export function cronAuthStatus(authHeader: string | null | undefined, secret: string | undefined): 200 | 401 | 503 {
  if (!secret) return 503;
  const m = /^Bearer (.+)$/.exec(authHeader ?? "");
  if (!m) return 401;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return 401;
  return timingSafeEqual(a, b) ? 200 : 401;
}

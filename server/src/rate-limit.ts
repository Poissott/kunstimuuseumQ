import type { Context, Next } from 'hono';
import { getConnInfo } from '@hono/node-server/conninfo';

/**
 * Fixed-window, in-memory rate limiter keyed by client IP.
 * Limits are deliberately generous: museum visitors on the guest Wi-Fi share one public IP.
 * Single-process only; use a shared store (e.g. Redis) if the server is ever scaled out.
 */

export function clientIp(c: Context): string {
  // Only trust X-Forwarded-For when explicitly running behind a reverse proxy.
  if (process.env.TRUST_PROXY === '1') {
    const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (forwarded) return forwarded;
  }
  return getConnInfo(c).remote.address ?? 'unknown';
}

export function rateLimit(name: string, max: number, windowMs: number) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  setInterval(() => {
    const now = Date.now();
    for (const [key, value] of hits) if (value.resetAt <= now) hits.delete(key);
  }, windowMs).unref();

  return async (c: Context, next: Next) => {
    const key = clientIp(c);
    const now = Date.now();
    let bucket = hits.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      hits.set(key, bucket);
    }
    bucket.count++;
    if (bucket.count > max) {
      c.header('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return c.json({ error: 'rate_limited', limiter: name }, 429);
    }
    await next();
  };
}

/** Counts failures only (e.g. wrong admin password) and blocks once `max` is reached. */
export function failureLimiter(max: number, windowMs: number) {
  const failures = new Map<string, { count: number; resetAt: number }>();
  return {
    isBlocked(ip: string): boolean {
      const entry = failures.get(ip);
      if (!entry || entry.resetAt <= Date.now()) return false;
      return entry.count >= max;
    },
    recordFailure(ip: string): void {
      const now = Date.now();
      const entry = failures.get(ip);
      if (!entry || entry.resetAt <= now) failures.set(ip, { count: 1, resetAt: now + windowMs });
      else entry.count++;
    },
  };
}

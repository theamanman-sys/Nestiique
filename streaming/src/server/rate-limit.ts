import 'server-only';

/**
 * Rate limiting.
 *
 * A sliding-window limiter with named policies, so a route asks for "auth" or
 * "write" instead of inventing numbers at the call site.
 *
 * The counter is process-local. That is correct for a single Node server and
 * honest about its limits — it is *not* shared between instances, so a
 * multi-instance deployment must put a shared limiter (nginx, Redis, a CDN
 * rule) in front. `db/schema.sql` ships a `rate_limit_buckets` table for that
 * hand-off.
 */

import { increment } from './observability';

export interface RateLimitPolicy {
  /** Requests allowed inside one window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export const RATE_LIMIT_POLICIES = {
  /** Sign-in, registration, guest sessions, OAuth. */
  auth: { limit: 60, windowMs: 10 * 60 * 1000 },
  /** Anything that changes stored state. */
  write: { limit: 120, windowMs: 60 * 1000 },
  /** Read-only API traffic. */
  read: { limit: 300, windowMs: 60 * 1000 },
  /** Search, suggestions and catalog discovery. */
  search: { limit: 120, windowMs: 60 * 1000 },
  /** The site assistant. */
  assistant: { limit: 30, windowMs: 60 * 1000 },
  /** Media byte-range requests. */
  stream: { limit: 900, windowMs: 60 * 1000 },
} as const satisfies Record<string, RateLimitPolicy>;

export type RateLimitPolicyName = keyof typeof RATE_LIMIT_POLICIES;

export interface RateLimitResult {
  ok: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the window frees at least one slot. */
  resetSeconds: number;
  retryAfterSeconds: number;
  policy: string;
}

interface Bucket {
  /** Kept for compatibility with the previous fixed-window shape. */
  count: number;
  resetAt: number;
  /** Timestamps of the requests still inside the window. */
  hits: number[];
}

const globalRef = globalThis as unknown as { __cinexaRate?: Map<string, Bucket> };

/**
 * Read the bucket map on every call (not at module load) so a test — or a
 * hot reload — can reset it by replacing the global.
 */
function buckets(): Map<string, Bucket> {
  return (globalRef.__cinexaRate ??= new Map());
}

/** Drop buckets whose window has fully elapsed, so the map cannot grow forever. */
function sweep(now: number): void {
  const map = buckets();
  if (map.size < 5000) return;
  for (const [key, bucket] of map.entries()) {
    if (bucket.resetAt <= now) map.delete(key);
  }
}

/**
 * Sliding-window check.
 *
 * `limit` requests are allowed inside `windowMs`; the request that crosses the
 * line is refused and told how long to wait.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  policy = 'custom',
): RateLimitResult {
  const now = Date.now();
  sweep(now);
  const map = buckets();
  const bucket = map.get(key) ?? { count: 0, resetAt: now + windowMs, hits: [] };

  const cutoff = now - windowMs;
  const hits = bucket.hits.filter((stamp) => stamp > cutoff);

  if (hits.length >= limit) {
    const oldest = hits[0] ?? now;
    const retryAfterMs = Math.max(0, oldest + windowMs - now);
    bucket.hits = hits;
    bucket.count = hits.length;
    bucket.resetAt = oldest + windowMs;
    map.set(key, bucket);
    increment('rate_limit_rejections_total', { policy });
    return {
      ok: false,
      limit,
      remaining: 0,
      resetSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
      policy,
    };
  }

  hits.push(now);
  bucket.hits = hits;
  bucket.count = hits.length;
  bucket.resetAt = now + windowMs;
  map.set(key, bucket);

  return {
    ok: true,
    limit,
    remaining: Math.max(0, limit - hits.length),
    resetSeconds: Math.ceil(windowMs / 1000),
    retryAfterSeconds: 0,
    policy,
  };
}

/** Check against a named policy. */
export function checkPolicy(policy: RateLimitPolicyName, key: string): RateLimitResult {
  const config = RATE_LIMIT_POLICIES[policy];
  return checkRateLimit(key, config.limit, config.windowMs, policy);
}

/**
 * Standard rate-limit headers (IETF draft shape, as used by the major CDNs).
 */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'RateLimit-Limit': String(result.limit),
    'RateLimit-Remaining': String(result.remaining),
    'RateLimit-Reset': String(result.resetSeconds),
  };
}

/**
 * Choose the policy for a request path.
 *
 * Monitoring endpoints are never limited — a probe that gets a 429 is worse
 * than no probe at all.
 */
export function policyForRequest(pathname: string, method: string): RateLimitPolicyName | null {
  if (!pathname.startsWith('/api/')) return null;
  if (
    pathname === '/api/health' ||
    pathname === '/api/ready' ||
    pathname === '/api/metrics' ||
    pathname === '/api/status'
  ) {
    return null;
  }
  if (pathname.startsWith('/api/auth/')) return 'auth';
  if (pathname === '/api/assistant') return 'assistant';
  if (pathname.startsWith('/api/stream/')) return 'stream';
  if (pathname.startsWith('/api/search') || pathname.startsWith('/api/catalog')) return 'search';
  if (method === 'GET' || method === 'HEAD') return 'read';
  return 'write';
}

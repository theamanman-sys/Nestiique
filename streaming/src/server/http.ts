import 'server-only';

/** Small HTTP helpers shared by every route handler. */

import { NextResponse } from 'next/server';
import { env } from '@/server/env';
import { increment, log } from '@/server/observability';
import { checkRateLimit, rateLimitHeaders, type RateLimitResult } from '@/server/rate-limit';

export function json<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function apiError(
  message: string,
  status = 400,
  extra?: Record<string, unknown>,
): NextResponse {
  return NextResponse.json({ error: message, ...extra }, { status });
}

/** Never leak an internal stack trace or driver message to a client. */
export function handleRouteError(error: unknown, context: string): NextResponse {
  const isZod = typeof error === 'object' && error !== null && 'issues' in error;
  if (isZod) {
    const issues = (error as { issues: Array<{ path: unknown[]; message: string }> }).issues;
    return NextResponse.json(
      {
        error: 'Some fields need attention.',
        fields: Object.fromEntries(issues.map((i) => [i.path.join('.'), i.message])),
      },
      { status: 422 },
    );
  }
  increment('http_server_errors_total', { route: context });
  log('error', 'route.failed', { context, error });
  if (env.isProduction) {
    return NextResponse.json({ error: 'Something went wrong on our side.' }, { status: 500 });
  }
  return NextResponse.json(
    {
      error: 'Something went wrong on our side.',
      detail: error instanceof Error ? error.message : String(error),
    },
    { status: 500 },
  );
}

export function clientIp(headers: Headers): string {
  if (env.trustProxy) {
    const forwarded = headers.get('x-forwarded-for');
    if (forwarded) return forwarded.split(',')[0]!.trim();
  }
  return headers.get('x-real-ip') ?? 'local';
}

/**
 * Rate limiter.
 *
 * A sliding window with named policies lives in `src/server/rate-limit.ts`;
 * this wrapper keeps the original call shape so existing routes read the same.
 * It is in-memory by design: it is correct for a single Node process and honest
 * about its limits. `db/schema.sql` ships a `rate_limit_buckets` table so a
 * shared (Redis/Postgres) limiter can replace it before running more than one
 * instance.
 */
export function rateLimit(key: string, limit: number, windowMs: number): {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
  limit: number;
  resetSeconds: number;
  policy: string;
} {
  return checkRateLimit(key, limit, windowMs, 'route');
}

export function tooManyRequests(retryAfterSeconds: number, result?: RateLimitResult): NextResponse {
  return NextResponse.json(
    { error: 'Too many attempts. Please wait a moment and try again.' },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfterSeconds),
        ...(result ? rateLimitHeaders(result) : {}),
        'Cache-Control': 'no-store',
      },
    },
  );
}

/** The id assigned to this request by the edge, when there is one. */
export function requestId(headers: Headers): string | null {
  return headers.get('x-request-id');
}
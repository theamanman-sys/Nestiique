import { NextResponse, type NextRequest } from 'next/server';

/**
 * The edge of the streaming server.
 *
 * Next.js 16 renamed `middleware` to `proxy`. This file runs before a request
 * reaches a route, and it is where a streaming server puts the checks that
 * must happen *before* any work is done:
 *
 *  - a **request id**, so a slow request can be traced through the logs;
 *  - a **cross-site write check**, so a page on another site cannot post to
 *    this server with the viewer's cookies attached;
 *  - a **rate limit** per policy, answered with the standard `RateLimit-*`
 *    headers so a client (or a CDN) can see the allowance it has left.
 *
 * Nothing here decides *who* the caller is. Authorisation stays in the route
 * handlers, where the session is actually verified.
 */

import { clientIp } from '@/server/http';
import { increment, observe } from '@/server/observability';
import {
  checkPolicy,
  policyForRequest,
  rateLimitHeaders,
  type RateLimitPolicyName,
} from '@/server/rate-limit';
import { isCrossSiteRequest, MAX_JSON_BODY_BYTES } from '@/server/security';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Methods that change state and therefore need the origin check. */
function isStateChange(method: string): boolean {
  return !SAFE_METHODS.has(method.toUpperCase());
}

/**
 * Reduce a path to a low-cardinality label so metrics do not explode into one
 * series per title id.
 */
export function routeLabel(pathname: string): string {
  return pathname
    .split('/')
    .map((segment) => {
      if (!segment) return segment;
      if (/^\d+$/.test(segment)) return ':id';
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(segment)) return ':id';
      if (segment.length > 24 && /[0-9]/.test(segment) && /[a-z]/i.test(segment)) return ':id';
      return segment;
    })
    .join('/');
}

function newRequestId(): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `req_${Date.now().toString(36)}_${random}`;
}

/** Only accept a caller-supplied id that is safe to echo into a header. */
function sanitiseRequestId(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) return null;
  return /^[A-Za-z0-9_.:-]+$/.test(trimmed) ? trimmed : null;
}

function finish(
  response: NextResponse,
  requestId: string,
  started: number,
): NextResponse {
  response.headers.set('x-request-id', requestId);
  response.headers.set('Server-Timing', `edge;dur=${(Date.now() - started).toFixed(1)}`);
  return response;
}

export function proxy(request: NextRequest) {
  const started = Date.now();
  const requestId = sanitiseRequestId(request.headers.get('x-request-id')) ?? newRequestId();
  const pathname = request.nextUrl.pathname;
  const method = request.method.toUpperCase();
  const isApi = pathname.startsWith('/api/');

  // 1. Cross-site writes are refused before any handler runs.
  if (isApi && isStateChange(method) && isCrossSiteRequest(request)) {
    increment('http_requests_refused_total', { reason: 'cross-site', route: routeLabel(pathname) });
    return finish(
      NextResponse.json(
        { error: 'Cross-site request refused.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      ),
      requestId,
      started,
    );
  }

  // 2. An oversized body is refused before it is buffered.
  if (isApi && isStateChange(method)) {
    const declared = Number(request.headers.get('content-length') ?? '0');
    if (Number.isFinite(declared) && declared > MAX_JSON_BODY_BYTES) {
      increment('http_requests_refused_total', { reason: 'body-too-large', route: routeLabel(pathname) });
      return finish(
        NextResponse.json(
          { error: 'That request body is too large.' },
          { status: 413, headers: { 'Cache-Control': 'no-store' } },
        ),
        requestId,
        started,
      );
    }
  }

  // 3. Rate limiting, per policy.
  const policy: RateLimitPolicyName | null = policyForRequest(pathname, method);
  let limitHeaders: Record<string, string> = {};

  if (policy) {
    const ip = clientIp(request.headers);
    const result = checkPolicy(policy, `${policy}:${ip}`);
    limitHeaders = rateLimitHeaders(result);
    if (!result.ok) {
      increment('http_requests_refused_total', { reason: 'rate-limit', route: routeLabel(pathname) });
      return finish(
        NextResponse.json(
          { error: 'Too many requests. Please wait a moment and try again.' },
          {
            status: 429,
            headers: {
              ...limitHeaders,
              'Retry-After': String(result.retryAfterSeconds),
              'Cache-Control': 'no-store',
            },
          },
        ),
        requestId,
        started,
      );
    }
  }

  // 4. Hand the request on, carrying the request id for the logs.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-request-id', requestId);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  for (const [key, value] of Object.entries(limitHeaders)) {
    response.headers.set(key, value);
  }

  increment('http_requests_total', { method, route: routeLabel(pathname) });
  observe('http_edge_duration_ms', Date.now() - started, { route: routeLabel(pathname) });

  return finish(response, requestId, started);
}

export const config = {
  matcher: [
    /*
     * Everything except static assets: the edge checks are only worth running
     * for requests that can do something.
     */
    '/((?!_next/static|_next/image|favicon.ico|robots.txt|.*\\.(?:svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|map)$).*)',
  ],
};

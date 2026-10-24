import 'server-only';

/**
 * HTTP caching helpers for JSON responses.
 *
 * A streaming server sits behind a CDN far more often than a normal site
 * does, so read endpoints should be cacheable *by the shared cache*, carry an
 * ETag, and answer `If-None-Match` with `304 Not Modified`. Without that, every
 * shelf re-fetches on every navigation.
 *
 * Personal endpoints must keep using `private, no-store` — those are the
 * viewer's own data and must never sit in a shared cache.
 */

import { NextResponse } from 'next/server';
import { sha256 } from './crypto';
import { increment } from './observability';

export interface CacheOptions {
  /** Browser cache lifetime in seconds. */
  maxAge?: number;
  /** Shared-cache (CDN) lifetime in seconds. */
  sMaxAge?: number;
  /** How long a shared cache may serve a stale copy while it revalidates. */
  staleWhileRevalidate?: number;
  /** `private` keeps the response out of shared caches. */
  private?: boolean;
  /** `no-store` forbids caching entirely. */
  noStore?: boolean;
  /** `immutable` tells caches the body will never change for this URL. */
  immutable?: boolean;
}

/** Strong ETag derived from the payload. */
export function etagFor(payload: unknown): string {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return `"${sha256(body).slice(0, 32)}"`;
}

/** True when the client already holds this representation. */
export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === '*') return true;
  return ifNoneMatch
    .split(',')
    .map((value) => value.trim().replace(/^W\//, ''))
    .some((value) => value === etag || value === `W/${etag}`);
}

/** Build a `Cache-Control` value from the options. */
export function cacheControl(options: CacheOptions = {}): string {
  if (options.noStore) return 'no-store';
  const parts: string[] = [options.private ? 'private' : 'public'];
  if (options.maxAge !== undefined) parts.push(`max-age=${Math.max(0, options.maxAge)}`);
  if (options.sMaxAge !== undefined) parts.push(`s-maxage=${Math.max(0, options.sMaxAge)}`);
  if (options.staleWhileRevalidate !== undefined) {
    parts.push(`stale-while-revalidate=${Math.max(0, options.staleWhileRevalidate)}`);
  }
  if (options.immutable) parts.push('immutable');
  return parts.join(', ');
}

/**
 * JSON response with an ETag and conditional-request handling.
 *
 * Returns `304` when the client already has the body, which is the cheapest
 * possible answer.
 */
export function jsonCacheable<T>(
  request: Request,
  data: T,
  options: CacheOptions = {},
): NextResponse {
  const etag = etagFor(data);
  const headers: Record<string, string> = {
    'Cache-Control': cacheControl(options),
    ETag: etag,
    Vary: 'Accept-Encoding',
  };

  if (etagMatches(request.headers.get('if-none-match'), etag)) {
    increment('http_conditional_responses_total', { result: 'not-modified' });
    return new NextResponse(null, { status: 304, headers });
  }

  increment('http_conditional_responses_total', { result: 'body' });
  return NextResponse.json(data, { headers });
}

/**
 * JSON response that is never shared and never stored — for anything that
 * belongs to a specific viewer.
 */
export function jsonPrivate<T>(data: T, init?: ResponseInit): NextResponse {
  const headers = new Headers(init?.headers);
  headers.set('Cache-Control', 'private, no-store');
  return NextResponse.json(data, { ...init, headers });
}

import 'server-only';

/**
 * Request safety checks that belong at the edge of the server.
 *
 * Two of them:
 *
 *  - **Cross-site writes.** A browser attaches `Origin` (and `Sec-Fetch-Site`)
 *    to every state-changing request. If the origin is not this site, the
 *    request is refused before it reaches a route handler. Cookies are
 *    `SameSite=Lax`, which already covers most of this; the explicit check
 *    covers the rest and gives a clear answer instead of a mystery 500.
 *  - **Body size.** A request body is read once and measured, so a large
 *    payload is rejected with `413` instead of being buffered.
 */

import { NextResponse } from 'next/server';

/** Largest JSON body any route accepts by default (64 KiB). */
export const MAX_JSON_BODY_BYTES = 64 * 1024;

export type OriginVerdict = 'same-origin' | 'cross-origin' | 'unknown';

/**
 * Classify where a request came from.
 *
 * `Sec-Fetch-Site` is the modern signal and is checked first; `Origin` is the
 * fallback. A request with neither header is a non-browser client (curl, a
 * server-to-server call, the smoke test) and is reported as `unknown`.
 */
export function classifyOrigin(request: Request): OriginVerdict {
  const site = request.headers.get('sec-fetch-site');
  if (site) {
    if (site === 'cross-site') return 'cross-origin';
    if (site === 'same-origin' || site === 'none') return 'same-origin';
  }

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      return origin === new URL(request.url).origin ? 'same-origin' : 'cross-origin';
    } catch {
      return 'unknown';
    }
  }

  return 'unknown';
}

/** True when the request demonstrably came from another site. */
export function isCrossSiteRequest(request: Request): boolean {
  return classifyOrigin(request) === 'cross-origin';
}

/** The response returned for a refused cross-site write. */
export function crossSiteResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Cross-site request refused.' },
    { status: 403, headers: { 'Cache-Control': 'no-store' } },
  );
}

export type BodyReadResult =
  | { ok: true; value: unknown }
  | { ok: false; response: NextResponse };

/**
 * Read a JSON body with a size ceiling.
 *
 * `content-length` is checked first (cheap), then the body itself is measured,
 * because the header can lie or be missing.
 */
export async function readJsonBody(
  request: Request,
  maxBytes: number = MAX_JSON_BODY_BYTES,
): Promise<BodyReadResult> {
  const declared = request.headers.get('content-length');
  if (declared) {
    const size = Number(declared);
    if (Number.isFinite(size) && size > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'That request body is too large.' },
          { status: 413, headers: { 'Cache-Control': 'no-store' } },
        ),
      };
    }
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'That request body could not be read.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  const size = new TextEncoder().encode(text).byteLength;
  if (size > maxBytes) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'That request body is too large.' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  if (!text.trim()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'A JSON body is required.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'That body is not valid JSON.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }
}

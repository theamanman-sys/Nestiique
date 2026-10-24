import 'server-only';

/**
 * The streaming origin.
 *
 * A streaming server should be able to hand the browser a byte range of a
 * file without exposing where the file actually lives. That is what this
 * module does:
 *
 *  - `Range` requests are understood (`bytes=0-1023`, `bytes=1024-`, `bytes=-500`)
 *    and answered with `206 Partial Content` and a correct `Content-Range`;
 *  - the response carries `Accept-Ranges: bytes`, so the player knows it can
 *    seek;
 *  - when the origin ignores `Range`, a small file is sliced here instead of
 *    pretending the range was honoured;
 *  - media bytes are **streamed**, never buffered: a slow origin must not
 *    make the server hold a whole segment in memory;
 *  - the origin URL is never taken from the client — the caller resolves it
 *    from the media manifest, which is what keeps this endpoint from being an
 *    open proxy.
 */

import { log } from './observability';

export interface ByteRange {
  start: number;
  /** Inclusive. */
  end: number;
}

export type RangeParseResult = ByteRange | null | 'unsatisfiable';

/**
 * Parse a `Range` header against a known resource size.
 *
 * Returns `null` when there is no usable range (the whole body is fine) and
 * `'unsatisfiable'` when the client asked for bytes that do not exist.
 */
export function parseRangeHeader(header: string | null, size: number): RangeParseResult {
  if (!header) return null;
  const match = /^bytes=(.+)$/i.exec(header.trim());
  if (!match) return null;

  // A multi-range request is answered with the first range only, which is
  // allowed by RFC 9110 and keeps the player simple.
  const first = match[1]!.split(',')[0]!.trim();
  const parts = first.split('-');
  if (parts.length !== 2) return null;

  const rawStart = parts[0]!.trim();
  const rawEnd = parts[1]!.trim();

  if (!rawStart && !rawEnd) return null;

  if (!rawStart) {
    // Suffix range: the last N bytes.
    const length = Number(rawEnd);
    if (!Number.isFinite(length) || length <= 0) return 'unsatisfiable';
    if (size <= 0) return 'unsatisfiable';
    const start = Math.max(0, size - length);
    return { start, end: size - 1 };
  }

  const start = Number(rawStart);
  if (!Number.isFinite(start) || start < 0) return 'unsatisfiable';
  if (size > 0 && start >= size) return 'unsatisfiable';

  if (!rawEnd) {
    return { start, end: Math.max(start, size - 1) };
  }

  const end = Number(rawEnd);
  if (!Number.isFinite(end) || end < start) return 'unsatisfiable';
  return { start, end: size > 0 ? Math.min(end, size - 1) : end };
}

/** Bytes of a file this server is willing to slice in memory. */
export const MAX_SLICE_BYTES = 32 * 1024 * 1024;

/** How long the origin may send nothing before the transfer is abandoned. */
export const UPSTREAM_IDLE_TIMEOUT_MS = 30_000;

export interface ProxyMediaOptions {
  /** Content type to advertise when the origin does not send one. */
  mimeType?: string;
  /** How long a shared cache may keep the bytes. */
  cacheSeconds?: number;
  /** Offered as a download name. */
  fileName?: string;
  /** Label used in logs. */
  label?: string;
  /** How long the origin may stay silent before the transfer is abandoned. */
  idleTimeoutMs?: number;
}

export interface UpstreamHandle {
  response: Response;
  /** Abandon the upstream transfer (used when the body stalls). */
  abort: (reason: string) => void;
}

function upstreamHeaders(request: Request): Headers {
  const headers = new Headers();
  // Ask for the raw bytes: a compressed body would not match Content-Range.
  headers.set('accept-encoding', 'identity');
  headers.set('user-agent', 'Cinexa-Stream/1.0');
  const range = request.headers.get('range');
  if (range) headers.set('range', range);
  return headers;
}

function baseHeaders(options: ProxyMediaOptions): Record<string, string> {
  const cacheSeconds = options.cacheSeconds ?? 3600;
  return {
    'Accept-Ranges': 'bytes',
    'Cache-Control': `public, max-age=${cacheSeconds}`,
    Vary: 'Range, Accept-Encoding',
  };
}

/**
 * Fetch a file from an origin, forwarding the client's byte range.
 *
 * Returns `null` when the origin could not be reached; the caller decides how
 * to report that.
 */
export async function fetchUpstream(
  request: Request,
  target: string,
  options: ProxyMediaOptions = {},
): Promise<UpstreamHandle | null> {
  const label = options.label ?? 'media';
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_IDLE_TIMEOUT_MS);

  try {
    const response = await fetch(target, {
      method,
      headers: upstreamHeaders(request),
      signal: controller.signal,
      redirect: 'follow',
    });
    return {
      response,
      abort: (reason: string) => {
        clearTimeout(timer);
        log('warn', 'media.upstream_aborted', { label, reason });
        controller.abort();
      },
    };
  } catch (error) {
    const aborted = (error as Error)?.name === 'AbortError';
    log('error', 'media.origin_failed', {
      label,
      reason: aborted ? 'timeout' : ((error as Error)?.message ?? 'network error'),
    });
    return null;
  } finally {
    // The header phase is over; the body is guarded by its own idle timer.
    clearTimeout(timer);
  }
}

/**
 * Look at the first bytes of a body without losing them.
 *
 * Used to recognise a nested playlist without buffering a whole media
 * segment: the first bytes are read, and the body is handed back as a stream
 * that starts with exactly those bytes.
 */
export async function peekBody(
  response: Response,
): Promise<{ head: string; body: ReadableStream<Uint8Array> | null }> {
  if (!response.body) return { head: '', body: null };

  const reader = response.body.getReader();
  const first = await reader.read();
  const head = first.done ? '' : new TextDecoder().decode(first.value.slice(0, 16));

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      if (!first.done) controller.enqueue(first.value);
    },
    async pull(controller) {
      try {
        const next = await reader.read();
        if (next.done) {
          controller.close();
          return;
        }
        controller.enqueue(next.value);
      } catch (error) {
        controller.error(error);
      }
    },
    cancel(reason) {
      void reader.cancel(reason).catch(() => undefined);
    },
  });

  return { head, body };
}

/**
 * Abandon a transfer that has gone quiet.
 *
 * A stalled origin must not hold a request open forever: the client gets an
 * ended stream and the server frees the socket.
 */
export function withIdleTimeout(
  body: ReadableStream<Uint8Array>,
  idleMs: number,
  onTimeout: () => void,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clear = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      // The timer measures the *origin*, not the client: it runs while this
      // server waits for the next byte and is cleared the moment one arrives.
      // A slow reader therefore never trips it.
      clear();
      timer = setTimeout(() => {
        onTimeout();
        void reader.cancel(new Error('upstream idle timeout')).catch(() => undefined);
      }, idleMs);

      try {
        const next = await reader.read();
        clear();
        if (next.done) {
          controller.close();
          return;
        }
        controller.enqueue(next.value);
      } catch (error) {
        clear();
        controller.error(error);
      }
    },
    cancel(reason) {
      clear();
      void reader.cancel(reason).catch(() => undefined);
    },
  });
}

/**
 * Turn an upstream response into the response the client receives.
 *
 * Handles the origin's own `206`, slices the file here when the origin ignored
 * the range, and turns `404`/`416`/server errors into honest answers.
 *
 * `body` overrides the upstream body — used when the body has already been
 * peeked at.
 */
export async function respondWithUpstream(
  request: Request,
  upstream: Response,
  options: ProxyMediaOptions = {},
  body?: ReadableStream<Uint8Array> | null,
): Promise<Response> {
  const label = options.label ?? 'media';
  const method = request.method === 'HEAD' ? 'HEAD' : 'GET';

  const headers = new Headers(baseHeaders(options));
  const contentType = upstream.headers.get('content-type') ?? options.mimeType;
  if (contentType) headers.set('content-type', contentType);
  const etag = upstream.headers.get('etag');
  if (etag) headers.set('etag', etag);
  const lastModified = upstream.headers.get('last-modified');
  if (lastModified) headers.set('last-modified', lastModified);
  if (options.fileName) {
    headers.set('content-disposition', `inline; filename="${options.fileName.replace(/"/g, '')}"`);
  }

  if (upstream.status === 404) {
    void upstream.body?.cancel().catch(() => undefined);
    return Response.json(
      { error: 'That file is not available at the media origin.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (upstream.status === 416) {
    void upstream.body?.cancel().catch(() => undefined);
    const size = upstream.headers.get('content-range');
    if (size) headers.set('content-range', size);
    return new Response(null, { status: 416, headers });
  }

  if (!upstream.ok) {
    void upstream.body?.cancel().catch(() => undefined);
    log('error', 'media.origin_failed', { label, status: upstream.status });
    return Response.json(
      { error: `The media origin answered ${upstream.status}.` },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const contentLength = Number(upstream.headers.get('content-length') ?? '');

  // The origin honoured the range.
  if (upstream.status === 206) {
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) headers.set('content-range', contentRange);
    const length = upstream.headers.get('content-length');
    if (length) headers.set('content-length', length);
    return new Response(method === 'HEAD' ? null : (body ?? upstream.body), {
      status: 206,
      headers,
    });
  }

  // The origin ignored the range. Slice it here when the file is small enough
  // to hold in memory; otherwise hand the whole file over and let the player
  // download it.
  const requestedRange = parseRangeHeader(request.headers.get('range'), contentLength);
  if (requestedRange && requestedRange !== 'unsatisfiable') {
    if (contentLength > 0 && contentLength <= MAX_SLICE_BYTES && !body) {
      try {
        const buffer = await upstream.arrayBuffer();
        const slice = buffer.slice(requestedRange.start, requestedRange.end + 1);
        headers.set('content-length', String(slice.byteLength));
        headers.set(
          'content-range',
          `bytes ${requestedRange.start}-${requestedRange.end}/${contentLength}`,
        );
        return new Response(method === 'HEAD' ? null : slice, { status: 206, headers });
      } catch {
        return Response.json(
          { error: 'The media origin could not be read.' },
          { status: 502, headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }
    log('warn', 'media.range_not_supported', { label, contentLength });
  }

  if (Number.isFinite(contentLength) && contentLength > 0) {
    headers.set('content-length', String(contentLength));
  }
  return new Response(method === 'HEAD' ? null : (body ?? upstream.body), {
    status: 200,
    headers,
  });
}

/**
 * Stream a remote file through this server, honouring byte ranges.
 */
export async function proxyMedia(
  request: Request,
  target: string,
  options: ProxyMediaOptions = {},
): Promise<Response> {
  const handle = await fetchUpstream(request, target, options);
  if (!handle) {
    return Response.json(
      { error: 'The media origin could not be reached.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const idleTimeoutMs = options.idleTimeoutMs ?? UPSTREAM_IDLE_TIMEOUT_MS;
  if (handle.response.body && idleTimeoutMs > 0) {
    const guarded = withIdleTimeout(handle.response.body, idleTimeoutMs, () =>
      handle.abort('idle timeout'),
    );
    return respondWithUpstream(request, handle.response, options, guarded);
  }

  return respondWithUpstream(request, handle.response, options);
}

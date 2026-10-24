import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRangeHeader } from '@/server/stream';
import { cacheControl, etagFor, etagMatches } from '@/server/http-cache';
import { idempotencyKey, resetIdempotency, withIdempotency } from '@/server/idempotency';
import {
  RATE_LIMIT_POLICIES,
  checkPolicy,
  checkRateLimit,
  policyForRequest,
  rateLimitHeaders,
} from '@/server/rate-limit';
import { classifyOrigin, isCrossSiteRequest, readJsonBody } from '@/server/security';
import { isMasterPlaylist, resolveUrl, rewritePlaylist } from '@/server/media/hls';
import {
  looksLikePlaylist,
  rewritePlaylistForProxy,
  segmentProxyUrl,
} from '@/server/media/proxy-playlist';
import { respondWithUpstream } from '@/server/stream';
import {
  increment,
  metricsSnapshot,
  observe,
  prometheusText,
  resetMetrics,
} from '@/server/observability';
import { UpstreamError, resilientFetch } from '@/server/fetch-resilient';

function resetBuckets() {
  (globalThis as unknown as { __cinexaRate?: Map<string, unknown> }).__cinexaRate = new Map();
}

describe('byte ranges', () => {
  it('reads an open-ended range', () => {
    expect(parseRangeHeader('bytes=100-', 1000)).toEqual({ start: 100, end: 999 });
  });

  it('reads a closed range', () => {
    expect(parseRangeHeader('bytes=0-99', 1000)).toEqual({ start: 0, end: 99 });
  });

  it('reads a suffix range', () => {
    expect(parseRangeHeader('bytes=-500', 1000)).toEqual({ start: 500, end: 999 });
  });

  it('clamps an end past the file', () => {
    expect(parseRangeHeader('bytes=900-5000', 1000)).toEqual({ start: 900, end: 999 });
  });

  it('refuses a start past the file', () => {
    expect(parseRangeHeader('bytes=2000-', 1000)).toBe('unsatisfiable');
  });

  it('refuses a backwards range', () => {
    expect(parseRangeHeader('bytes=500-100', 1000)).toBe('unsatisfiable');
  });

  it('ignores a header it does not understand', () => {
    expect(parseRangeHeader('items=0-10', 1000)).toBeNull();
    expect(parseRangeHeader(null, 1000)).toBeNull();
  });

  it('uses the first range of a multi-range request', () => {
    expect(parseRangeHeader('bytes=0-9,20-29', 1000)).toEqual({ start: 0, end: 9 });
  });
});

describe('http caching', () => {
  it('builds a stable etag for the same payload', () => {
    expect(etagFor({ a: 1 })).toBe(etagFor({ a: 1 }));
  });

  it('builds a different etag for a different payload', () => {
    expect(etagFor({ a: 1 })).not.toBe(etagFor({ a: 2 }));
  });

  it('matches a weak or strong validator', () => {
    const etag = etagFor({ a: 1 });
    expect(etagMatches(etag, etag)).toBe(true);
    expect(etagMatches(`W/${etag}`, etag)).toBe(true);
    expect(etagMatches(`"other", ${etag}`, etag)).toBe(true);
    expect(etagMatches('*', etag)).toBe(true);
    expect(etagMatches('"nope"', etag)).toBe(false);
    expect(etagMatches(null, etag)).toBe(false);
  });

  it('writes a cache policy that a shared cache can use', () => {
    expect(cacheControl({ maxAge: 30, sMaxAge: 60, staleWhileRevalidate: 300 })).toBe(
      'public, max-age=30, s-maxage=60, stale-while-revalidate=300',
    );
    expect(cacheControl({ private: true, noStore: true })).toBe('no-store');
  });
});

describe('idempotency', () => {
  beforeEach(() => {
    resetIdempotency();
  });

  it('runs the handler once for the same key', async () => {
    const handler = vi.fn(async () => ({ status: 200, body: { ok: true } }));
    const request = new Request('http://localhost/api/test', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'abc' },
    });

    const first = await withIdempotency(request, 'scope', handler);
    const second = await withIdempotency(request, 'scope', handler);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(first.replayed).toBe(false);
    expect(second.replayed).toBe(true);
    expect(second.body).toEqual({ ok: true });
  });

  it('keeps different scopes apart', async () => {
    const handler = vi.fn(async () => ({ status: 200, body: { ok: true } }));
    const request = new Request('http://localhost/api/test', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'abc' },
    });

    await withIdempotency(request, 'one', handler);
    await withIdempotency(request, 'two', handler);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('runs the handler when there is no key', async () => {
    const handler = vi.fn(async () => ({ status: 200, body: { ok: true } }));
    const request = new Request('http://localhost/api/test', { method: 'POST' });
    const outcome = await withIdempotency(request, 'scope', handler);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(outcome.replayed).toBe(false);
  });

  it('ignores an unreadable key', () => {
    expect(idempotencyKey(new Request('http://localhost/'))).toBeNull();
    expect(
      idempotencyKey(
        new Request('http://localhost/', { headers: { 'Idempotency-Key': 'x'.repeat(300) } }),
      ),
    ).toBeNull();
  });
});

describe('rate limiting', () => {
  beforeEach(() => {
    resetBuckets();
  });

  it('allows up to the limit and then refuses', () => {
    const first = checkRateLimit('k', 3, 60_000);
    const second = checkRateLimit('k', 3, 60_000);
    const third = checkRateLimit('k', 3, 60_000);
    const fourth = checkRateLimit('k', 3, 60_000);

    expect(first.ok).toBe(true);
    expect(second.remaining).toBe(1);
    expect(third.ok).toBe(true);
    expect(fourth.ok).toBe(false);
    expect(fourth.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('reports the standard headers', () => {
    const result = checkRateLimit('h', 10, 60_000);
    const headers = rateLimitHeaders(result);
    expect(headers['RateLimit-Limit']).toBe('10');
    expect(headers['RateLimit-Remaining']).toBe('9');
    expect(Number(headers['RateLimit-Reset'])).toBeGreaterThan(0);
  });

  it('never limits a monitoring endpoint', () => {
    expect(policyForRequest('/api/health', 'GET')).toBeNull();
    expect(policyForRequest('/api/ready', 'GET')).toBeNull();
    expect(policyForRequest('/api/metrics', 'GET')).toBeNull();
  });

  it('picks a policy by path and method', () => {
    expect(policyForRequest('/api/auth/login', 'POST')).toBe('auth');
    expect(policyForRequest('/api/catalog/discover', 'GET')).toBe('search');
    expect(policyForRequest('/api/library/progress', 'POST')).toBe('write');
    expect(policyForRequest('/home', 'GET')).toBeNull();
  });

  it('applies the named policy', () => {
    const result = checkPolicy('search', 'search-key');
    expect(result.limit).toBe(RATE_LIMIT_POLICIES.search.limit);
    expect(result.policy).toBe('search');
  });
});

describe('request safety', () => {
  it('treats a matching origin as same-origin', () => {
    const request = new Request('http://localhost:3000/api/test', {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000' },
    });
    expect(classifyOrigin(request)).toBe('same-origin');
    expect(isCrossSiteRequest(request)).toBe(false);
  });

  it('treats another origin as cross-origin', () => {
    const request = new Request('http://localhost:3000/api/test', {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
    });
    expect(classifyOrigin(request)).toBe('cross-origin');
    expect(isCrossSiteRequest(request)).toBe(true);
  });

  it('trusts sec-fetch-site over the origin header', () => {
    const request = new Request('http://localhost:3000/api/test', {
      method: 'POST',
      headers: { Origin: 'http://localhost:3000', 'Sec-Fetch-Site': 'cross-site' },
    });
    expect(isCrossSiteRequest(request)).toBe(true);
  });

  it('reports a request without browser headers as unknown', () => {
    const request = new Request('http://localhost:3000/api/test', { method: 'POST' });
    expect(classifyOrigin(request)).toBe('unknown');
    expect(isCrossSiteRequest(request)).toBe(false);
  });

  it('rejects an oversized body', async () => {
    const request = new Request('http://localhost/api/test', {
      method: 'POST',
      body: JSON.stringify({ padding: 'x'.repeat(200) }),
    });
    const result = await readJsonBody(request, 64);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(413);
  });

  it('reads a valid body', async () => {
    const request = new Request('http://localhost/api/test', {
      method: 'POST',
      body: JSON.stringify({ a: 1 }),
    });
    const result = await readJsonBody(request);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual({ a: 1 });
  });

  it('refuses a body that is not JSON', async () => {
    const request = new Request('http://localhost/api/test', {
      method: 'POST',
      body: 'not json',
    });
    const result = await readJsonBody(request);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(400);
  });
});

describe('hls playlist rewriting', () => {
  it('resolves relative references', () => {
    expect(resolveUrl('https://example.test/a/master.m3u8', 'seg1.ts')).toBe(
      'https://example.test/a/seg1.ts',
    );
    expect(resolveUrl('https://example.test/a/master.m3u8', '/seg1.ts')).toBe(
      'https://example.test/seg1.ts',
    );
  });

  it('rewrites segment lines and tag attributes', () => {
    const playlist = [
      '#EXTM3U',
      '#EXT-X-MAP:URI="init.mp4"',
      '#EXTINF:9.0,',
      'segment0.ts',
      '#EXTINF:9.0,',
      'segment1.ts',
    ].join('\n');

    const rewritten = rewritePlaylist(playlist, {
      baseUrl: 'https://example.test/v/index.m3u8',
      rewrite: (absolute) => `/proxy?u=${encodeURIComponent(absolute)}`,
    });

    expect(rewritten).toContain('#EXT-X-MAP:URI="/proxy?u=');
    expect(rewritten).toContain('/proxy?u=https%3A%2F%2Fexample.test%2Fv%2Fsegment0.ts');
    expect(rewritten).not.toContain('\nsegment0.ts');
  });

  it('leaves a data URI alone', () => {
    const rewritten = rewritePlaylist('#EXT-X-KEY:METHOD=AES-128,URI="data:text/plain;base64,AA"', {
      baseUrl: 'https://example.test/v/index.m3u8',
      rewrite: () => '/proxy',
    });
    expect(rewritten).toContain('URI="data:text/plain;base64,AA"');
  });

  it('recognises a master playlist', () => {
    expect(isMasterPlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nv.m3u8')).toBe(true);
  });
});

describe('the streaming origin', () => {
  it('points a playlist back at this server', () => {
    const url = segmentProxyUrl('bbb-hls', 'https://example.test/segment0.ts');
    expect(url.startsWith('/api/stream/bbb-hls/segment?u=')).toBe(true);
    const encoded = decodeURIComponent(url.split('u=')[1]!);
    expect(Buffer.from(encoded, 'base64url').toString('utf8')).toBe(
      'https://example.test/segment0.ts',
    );
  });

  it('rewrites a nested playlist against its own url', () => {
    const rewritten = rewritePlaylistForProxy(
      ['#EXTM3U', '#EXTINF:9.0,', 'seg0.ts'].join('\n'),
      'https://example.test/variant/playlist.m3u8',
      'bbb-hls',
    );
    // Relative references resolve against the *nested* playlist, not the master.
    expect(rewritten).toContain(
      encodeURIComponent(
        Buffer.from('https://example.test/variant/seg0.ts', 'utf8').toString('base64url'),
      ),
    );
  });

  it('recognises a playlist by content type or by its first bytes', () => {
    expect(looksLikePlaylist('application/vnd.apple.mpegurl', '')).toBe(true);
    expect(looksLikePlaylist('audio/mpegurl', '')).toBe(true);
    expect(looksLikePlaylist(null, '#EXTM3U\n#EXTINF:9.0,')).toBe(true);
    expect(looksLikePlaylist('video/mp2t', '#EXTM3U')).toBe(true);
    expect(looksLikePlaylist('video/mp4', '')).toBe(false);
    expect(looksLikePlaylist('video/mp2t', 'binary bytes')).toBe(false);
  });

  it('answers a byte range with 206 and a content range', async () => {
    const request = new Request('http://localhost/api/stream/x', {
      headers: { Range: 'bytes=10-19' },
    });
    const upstream = new Response(new Uint8Array(100), {
      status: 200,
      headers: { 'content-length': '100', 'content-type': 'video/mp4' },
    });

    const response = await respondWithUpstream(request, upstream, {});
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 10-19/100');
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect((await response.arrayBuffer()).byteLength).toBe(10);
  });

  it('keeps an origin that honoured the range', async () => {
    const request = new Request('http://localhost/api/stream/x', {
      headers: { Range: 'bytes=0-9' },
    });
    const upstream = new Response(new Uint8Array(10), {
      status: 206,
      headers: { 'content-length': '10', 'content-range': 'bytes 0-9/100' },
    });

    const response = await respondWithUpstream(request, upstream, {});
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 0-9/100');
  });

  it('reports a missing file honestly', async () => {
    const request = new Request('http://localhost/api/stream/x');
    const upstream = new Response('gone', { status: 404 });

    const response = await respondWithUpstream(request, upstream, {});
    expect(response.status).toBe(404);
    expect((await response.json()).error).toContain('not available');
  });

  it('turns an origin failure into a bad gateway', async () => {
    const request = new Request('http://localhost/api/stream/x');
    const upstream = new Response('boom', { status: 500 });

    const response = await respondWithUpstream(request, upstream, {});
    expect(response.status).toBe(502);
  });
});

describe('metrics', () => {
  beforeEach(() => {
    resetMetrics();
  });

  it('counts and exposes counters', () => {
    increment('things_total', { kind: 'a' });
    increment('things_total', { kind: 'a' });
    increment('things_total', { kind: 'b' });

    const snapshot = metricsSnapshot();
    const a = snapshot.counters.find(
      (counter) => counter.name === 'things_total' && counter.labels.kind === 'a',
    );
    expect(a?.value).toBe(2);

    const text = prometheusText();
    expect(text).toContain('# TYPE things_total counter');
    expect(text).toContain('things_total{kind="a"} 2');
  });

  it('records timings as a histogram', () => {
    observe('thing_duration_ms', 12, { route: '/x' });
    observe('thing_duration_ms', 400, { route: '/x' });

    const snapshot = metricsSnapshot();
    const entry = snapshot.histograms.find((item) => item.name === 'thing_duration_ms');
    expect(entry?.count).toBe(2);
    expect(entry?.max).toBe(400);

    const text = prometheusText();
    expect(text).toContain('# TYPE thing_duration_ms histogram');
    expect(text).toContain('thing_duration_ms_count{route="/x"} 2');
  });
});

describe('resilient fetch', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retries a 503 and then succeeds', async () => {
    const responses = [
      new Response('nope', { status: 503 }),
      new Response('yep', { status: 200 }),
    ];
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => responses.shift() as Response);

    const response = await resilientFetch('https://example.test/x', {
      label: 'test',
      retries: 1,
    });
    expect(response.status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('gives up with an honest error', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('no', { status: 500 }));

    await expect(
      resilientFetch('https://example.test/x', { label: 'test', retries: 0 }),
    ).rejects.toBeInstanceOf(UpstreamError);
  });

  it('does not retry a client error', async () => {
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response('no', { status: 404 }));

    const response = await resilientFetch('https://example.test/x', { label: 'test', retries: 2 });
    expect(response.status).toBe(404);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

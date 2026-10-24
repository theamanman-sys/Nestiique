import { env } from '@/server/env';
import { increment, metricsSnapshot, prometheusText } from '@/server/observability';

/**
 * Metrics in Prometheus text format.
 *
 * The numbers here are the server's own: requests per route, edge timings,
 * upstream timings, rejected requests, cache hits. Nothing is estimated.
 *
 * When `CINEXA_METRICS_TOKEN` is set the endpoint needs
 * `Authorization: Bearer <token>`. When it is not set the endpoint is open,
 * which is the right default for a server on a private network — but it should
 * not be left open on a public host.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request): Promise<Response> {
  increment('metrics_scrapes_total', {});

  if (env.metricsToken) {
    const header = request.headers.get('authorization') ?? '';
    const presented = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (presented !== env.metricsToken) {
      return Response.json(
        { error: 'A metrics token is required.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }

  const body = prometheusText();
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/** The same numbers as JSON, for the diagnostics panel. */
export function metricsJson() {
  return metricsSnapshot();
}

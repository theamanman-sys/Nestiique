import 'server-only';

/**
 * Outbound requests that survive a flaky upstream.
 *
 * A streaming server talks to three kinds of upstream: a metadata provider
 * (TMDB), a media origin (CDN or object storage), and the update feed. Any of
 * them can be slow, rate-limited or briefly down.
 *
 * This module adds the three things every real client needs:
 *
 *  - a **timeout**, so a hung socket cannot hold a request open forever;
 *  - **retry with exponential backoff and jitter**, for the failures that are
 *    worth retrying (network errors, 429, 5xx) — and only those;
 *  - **honest error reporting**, so the caller knows the upstream's status
 *    instead of guessing.
 */

import { increment, log, observe } from './observability';

export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body = '',
  ) {
    super(message);
    this.name = 'UpstreamError';
  }
}

export interface ResilientFetchOptions {
  /** Per-attempt timeout in milliseconds. */
  timeoutMs?: number;
  /** Extra attempts after the first one. */
  retries?: number;
  /** Request init. Next's `next: { revalidate }` is passed straight through. */
  init?: RequestInit;
  /** Name used in logs and metrics. */
  label?: string;
}

const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_RETRIES = 2;
const BASE_BACKOFF_MS = 250;
const MAX_BACKOFF_MS = 4000;

/** Statuses worth trying again. */
function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Backoff with full jitter, so a fleet does not retry in lockstep. */
function backoffMs(attempt: number, retryAfter?: string | null): number {
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(MAX_BACKOFF_MS * 4, seconds * 1000);
    }
  }
  const ceiling = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** attempt);
  return Math.round(Math.random() * ceiling);
}

/**
 * Fetch with a timeout and retries.
 *
 * The response body is *not* read here — the caller decides when to consume
 * it, so a retry never duplicates a partially-read stream.
 */
export async function resilientFetch(
  url: string,
  options: ResilientFetchOptions = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? DEFAULT_RETRIES;
  const label = options.label ?? 'upstream';

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = Date.now();

    try {
      const response = await fetch(url, {
        ...options.init,
        signal: controller.signal,
      });

      observe('upstream_request_duration_ms', Date.now() - started, { upstream: label });

      if (response.ok || !isRetryableStatus(response.status)) {
        if (!response.ok) {
          increment('upstream_errors_total', { upstream: label, status: String(response.status) });
        }
        return response;
      }

      lastError = new UpstreamError(
        `${label} responded ${response.status}`,
        response.status,
        await response.text().catch(() => ''),
      );
      increment('upstream_errors_total', { upstream: label, status: String(response.status) });

      if (attempt === retries) break;

      const wait = backoffMs(attempt, response.headers.get('retry-after'));
      log('warn', 'upstream.retry', {
        upstream: label,
        status: response.status,
        attempt: attempt + 1,
        waitMs: wait,
      });
      await sleep(wait);
    } catch (error) {
      const aborted = (error as Error)?.name === 'AbortError';
      observe('upstream_request_duration_ms', Date.now() - started, { upstream: label });
      lastError = aborted
        ? new UpstreamError(`${label} timed out after ${timeoutMs}ms`, 504)
        : new UpstreamError(
            `${label} request failed: ${(error as Error)?.message ?? 'unknown error'}`,
            502,
          );
      increment('upstream_errors_total', { upstream: label, status: aborted ? 'timeout' : 'network' });

      if (attempt === retries) break;

      const wait = backoffMs(attempt, null);
      log('warn', 'upstream.retry', {
        upstream: label,
        attempt: attempt + 1,
        waitMs: wait,
        reason: aborted ? 'timeout' : 'network error',
      });
      await sleep(wait);
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError instanceof UpstreamError
    ? lastError
    : new UpstreamError(`${label} request failed`, 502);
}

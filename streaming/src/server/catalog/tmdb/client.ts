import 'server-only';

/**
 * TMDB metadata client.
 *
 * TMDB supplies *metadata and artwork only*. It grants no right to stream any
 * film; playback is resolved exclusively through the media manifest.
 *
 * Responses are cached with Next.js `fetch` revalidation and every field is
 * read defensively — a missing or reshaped field yields `null`, never a guess.
 */

import { env } from '@/server/env';
import { resilientFetch, UpstreamError } from '@/server/fetch-resilient';
import type { TitleKind } from '@/types/catalog';

const REQUEST_TIMEOUT_MS = 8000;

export type Json = Record<string, unknown>;
type QueryValue = string | number | boolean | undefined;

export class TmdbError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'TmdbError';
  }
}

export function isTmdbConfigured(): boolean {
  return Boolean(env.tmdb.apiKey || env.tmdb.apiToken);
}

async function tmdbFetch<T>(path: string, params: Record<string, QueryValue>, revalidate: number): Promise<T> {
  const url = new URL(`${env.tmdb.baseUrl}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '' || value === false) continue;
    url.searchParams.set(key, String(value));
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (env.tmdb.apiToken) headers.Authorization = `Bearer ${env.tmdb.apiToken}`;
  if (env.tmdb.apiKey) url.searchParams.set('api_key', env.tmdb.apiKey);

  // The provider is a third party on a shared network, so the request gets a
  // timeout and one retry with backoff. Next.js still caches the answer.
  let response: Response;
  try {
    response = await resilientFetch(url.toString(), {
      label: 'tmdb',
      timeoutMs: REQUEST_TIMEOUT_MS,
      retries: 1,
      init: {
        headers,
        next: { revalidate },
      },
    });
  } catch (error) {
    if (error instanceof UpstreamError) {
      throw new TmdbError(error.message, error.status);
    }
    throw new TmdbError((error as Error).message ?? 'TMDB request failed', 502);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new TmdbError(
      `TMDB responded ${response.status}${detail ? `: ${detail.slice(0, 180)}` : ''}`,
      response.status,
    );
  }

  return (await response.json()) as T;
}

export function mediaTypePath(kind: TitleKind): 'movie' | 'tv' {
  return kind === 'movie' ? 'movie' : 'tv';
}

// --- Defensive readers -----------------------------------------------------

export function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function strArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export function imagePath(
  path: unknown,
  size: 'w185' | 'w342' | 'w500' | 'w780' | 'original',
): string | null {
  const value = str(path);
  if (!value) return null;
  return `${env.tmdb.imageBaseUrl}/${size}${value}`;
}

export interface PagedResult<T> {
  page: number;
  total_pages: number;
  total_results?: number;
  results: T[];
}

export function paged<T = Json>(value: unknown): PagedResult<T> {
  const record = (value ?? {}) as Json;
  const page = num(record.page) ?? 1;
  const totalPages = num(record.total_pages) ?? 1;
  return {
    page,
    total_pages: totalPages,
    total_results: num(record.total_results) ?? undefined,
    results: Array.isArray(record.results) ? (record.results as T[]) : [],
  };
}

export { tmdbFetch };
/** Shared query-parameter parsing helpers for API routes. */

export function parseIntParam(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parsePageParam(value: string | null, fallback = 1): number {
  const parsed = parseIntParam(value);
  if (parsed === null || parsed < 1) return fallback;
  return Math.min(parsed, 500);
}

export function parseLimitParam(value: string | null, fallback: number, max = 40): number {
  const parsed = parseIntParam(value);
  if (parsed === null) return fallback;
  return Math.min(Math.max(parsed, 1), max);
}
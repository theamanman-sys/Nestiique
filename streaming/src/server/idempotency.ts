import 'server-only';

/**
 * Idempotency keys.
 *
 * A double-clicked button, a retried request or a flaky network can send the
 * same write twice. The server should apply it once.
 *
 * A client sends `Idempotency-Key: <unique value>`; the first request runs and
 * the answer is remembered. A repeat of the same key replays the stored answer
 * instead of doing the work again. Keys are scoped per route and per viewer,
 * expire after 24 hours, and are stored in memory — a single server's memory,
 * which is honest about what it can guarantee.
 */

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_KEY_LENGTH = 200;

export interface IdempotentOutcome<T> {
  status: number;
  body: T;
  /** True when the answer was replayed rather than recomputed. */
  replayed: boolean;
}

interface StoredEntry {
  expiresAt: number;
  status: number;
  body: unknown;
}

const globalRef = globalThis as unknown as { __cinexaIdempotency?: Map<string, StoredEntry> };

function store(): Map<string, StoredEntry> {
  return (globalRef.__cinexaIdempotency ??= new Map());
}

/** Read and validate the key from the request headers. */
export function idempotencyKey(request: Request): string | null {
  const raw = request.headers.get('idempotency-key');
  if (!raw) return null;
  const key = raw.trim();
  if (!key || key.length > MAX_KEY_LENGTH) return null;
  return key;
}

/**
 * Run `handler` at most once per (scope, key).
 *
 * Without a key the handler simply runs — idempotency is opt-in per client.
 */
export async function withIdempotency<T>(
  request: Request,
  scope: string,
  handler: () => Promise<{ status: number; body: T }>,
): Promise<IdempotentOutcome<T>> {
  const key = idempotencyKey(request);
  if (!key) {
    const result = await handler();
    return { ...result, replayed: false };
  }

  const map = store();
  const storageKey = `${scope}:${key}`;
  const now = Date.now();

  const existing = map.get(storageKey);
  if (existing && existing.expiresAt > now) {
    return { status: existing.status, body: existing.body as T, replayed: true };
  }

  // Clear expired entries occasionally so the map cannot grow without bound.
  if (map.size > 1000) {
    for (const [entryKey, entry] of map.entries()) {
      if (entry.expiresAt <= now) map.delete(entryKey);
    }
  }

  const result = await handler();
  map.set(storageKey, {
    expiresAt: now + TTL_MS,
    status: result.status,
    body: result.body,
  });
  return { ...result, replayed: false };
}

/** Test helper: forget every remembered answer. */
export function resetIdempotency(): void {
  store().clear();
}

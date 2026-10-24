/**
 * Idempotency keys for writes.
 *
 * A key identifies one *intent*. The server applies an intent once and replays
 * the first answer for any repeat of the same key, so a double-click or a
 * retried request cannot count twice.
 *
 * The key must be reused for a retry of the same intent and changed for a new
 * one — never generated per attempt.
 */

/** A fresh key for one intent. */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

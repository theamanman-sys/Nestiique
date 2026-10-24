import 'server-only';

/**
 * Process lifecycle: crash reporting and periodic housekeeping.
 *
 * A long-running streaming server should:
 *
 *  - write down every unexpected failure as a structured line, so a crash is
 *    visible in the logs instead of vanishing;
 *  - do the small amounts of housekeeping a server accumulates (expired
 *    sessions) on a timer rather than on the request path.
 *
 * The housekeeping interval is `unref`'d, so it never keeps the process alive
 * on its own.
 */

import { log } from './observability';

const globalRef = globalThis as unknown as { __cinexaLifecycle?: boolean };

/** How often expired sessions are swept. */
const HOUSEKEEPING_INTERVAL_MS = 30 * 60 * 1000;

export function installProcessHandlers(): void {
  if (globalRef.__cinexaLifecycle) return;
  globalRef.__cinexaLifecycle = true;

  process.on('unhandledRejection', (reason) => {
    log('error', 'process.unhandled_rejection', {
      reason: reason instanceof Error ? reason.message : String(reason),
      stack: reason instanceof Error ? reason.stack : undefined,
    });
  });

  process.on('uncaughtException', (error) => {
    // Log and keep serving. The process supervisor (or the container runtime)
    // is the right place to decide whether to restart.
    log('error', 'process.uncaught_exception', { error });
  });

  const timer = setInterval(() => {
    void sweepExpiredSessions();
  }, HOUSEKEEPING_INTERVAL_MS);
  timer.unref?.();

  log('info', 'process.lifecycle_ready', {
    housekeepingMs: HOUSEKEEPING_INTERVAL_MS,
  });
}

/**
 * Remove sessions that have already expired.
 *
 * Returns how many were removed, so the caller can log it.
 */
export async function sweepExpiredSessions(): Promise<number> {
  try {
    const { mutate } = await import('./db/store');
    let removed = 0;
    await mutate((data) => {
      const now = Date.now();
      for (const [hash, session] of Object.entries(data.sessions)) {
        const expiry = new Date(session.expiresAt).getTime();
        if (!Number.isFinite(expiry) || expiry < now) {
          delete data.sessions[hash];
          removed += 1;
        }
      }
    });
    if (removed > 0) log('info', 'sessions.swept', { removed });
    return removed;
  } catch (error) {
    log('error', 'sessions.sweep_failed', { error });
    return 0;
  }
}

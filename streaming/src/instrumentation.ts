import type { Instrumentation } from 'next';

/**
 * Server instrumentation.
 *
 * `register` runs once when the server starts: it installs the process-level
 * crash reporting and the housekeeping timer.
 *
 * `onRequestError` catches the errors Next.js sees but that never reached a
 * route handler's own `try/catch` (a rendering error, a proxy error, a
 * streaming failure). They are written as structured lines with the request
 * path, so a crash can be traced back to a single URL.
 */

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { installProcessHandlers } = await import('@/server/lifecycle');
    installProcessHandlers();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const { log } = await import('@/server/observability');
  const digest =
    typeof error === 'object' && error !== null && 'digest' in error
      ? String((error as { digest: unknown }).digest)
      : undefined;

  log('error', 'request.failed', {
    message: error instanceof Error ? error.message : String(error),
    digest,
    path: request.path,
    method: request.method,
    routeType: context.routeType,
    routePath: context.routePath,
    routerKind: context.routerKind,
  });
};

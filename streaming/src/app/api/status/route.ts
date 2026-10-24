import { buildStatusReport } from '@/server/diagnostics';
import { handleRouteError, json } from '@/server/http';

export const dynamic = 'force-dynamic';

/** Live diagnostics for the crack menu's Problems panel. */
export async function GET() {
  try {
    return json(await buildStatusReport(), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return handleRouteError(error, 'diagnostics');
  }
}

import { checkForUpdates } from '@/server/updates';
import { handleRouteError, json } from '@/server/http';

export const dynamic = 'force-dynamic';

/** Update check + bundled changelog for the crack menu's Updates panel. */
export async function GET() {
  try {
    return json(await checkForUpdates(), {
      headers: { 'Cache-Control': 'private, max-age=60' },
    });
  } catch (error) {
    return handleRouteError(error, 'update check');
  }
}

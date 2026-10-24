import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import { clearHistory, listHistory, removeHistoryEntry } from '@/server/db/repository';
import { apiError, handleRouteError, json } from '@/server/http';

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in to see your history.', 401);
    const entries = await listHistory(user.profileId, 200);
    return json(
      {
        history: entries.map((entry) => ({
          id: entry.id,
          titleId: entry.titleId,
          watchedAt: entry.watchedAt,
          secondsWatched: entry.secondsWatched,
          snapshot: entry.snapshot,
        })),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return handleRouteError(error, 'list history');
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in first.', 401);
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (id) {
      const removed = await removeHistoryEntry(user.profileId, id);
      return json({ ok: true, removed });
    }
    const removed = await clearHistory(user.profileId);
    return json({ ok: true, removed });
  } catch (error) {
    return handleRouteError(error, 'clear history');
  }
}

export const historyIdSchema = z.object({ id: z.string().min(1) });
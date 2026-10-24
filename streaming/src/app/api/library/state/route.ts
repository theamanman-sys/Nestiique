import { getSessionUser } from '@/server/auth';
import { apiError, handleRouteError, json } from '@/server/http';
import {
  isFavorite,
  isInWatchlist,
  listContinueWatching,
  listFavorites,
  listHistory,
  listWatchlist,
} from '@/server/db/repository';

/**
 * Everything the client-side library needs in one request.
 *
 * The profile id comes from the session, never from the request body, so one
 * viewer can never read another's library.
 */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in to see your library.', 401);
    const profileId = user.profileId;

    const [watchlist, favorites, progress, history] = await Promise.all([
      listWatchlist(profileId),
      listFavorites(profileId),
      listContinueWatching(profileId, 60),
      listHistory(profileId, 80),
    ]);

    const [watchlistChecks, favoriteChecks] = await Promise.all([
      Promise.all(watchlist.map((item) => isInWatchlist(profileId, item.id))),
      Promise.all(favorites.map((item) => isFavorite(profileId, item.id))),
    ]);

    return json(
      {
        watchlistIds: watchlist.filter((_, index) => watchlistChecks[index]).map((item) => item.id),
        favoriteIds: favorites.filter((_, index) => favoriteChecks[index]).map((item) => item.id),
        progress: progress.map((entry) => ({
          titleId: entry.titleId,
          positionSeconds: entry.positionSeconds,
          durationSeconds: entry.durationSeconds,
          completed: entry.completed,
          updatedAt: entry.updatedAt,
        })),
        watchedIds: history
          .filter((entry) => entry.secondsWatched >= 600)
          .map((entry) => entry.titleId),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return handleRouteError(error, 'library state');
  }
}
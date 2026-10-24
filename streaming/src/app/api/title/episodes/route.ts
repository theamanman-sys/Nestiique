import { z } from 'zod';
import { tmdbEpisodes } from '@/server/catalog/tmdb/provider';
import { getCatalogProvider } from '@/server/catalog';
import { parseRef } from '@/server/catalog';
import { apiError, handleRouteError, json } from '@/server/http';
import { mediaForEpisode } from '@/server/media/manifest';
import { makeTitleId } from '@/server/catalog/provider';

const querySchema = z.object({
  id: z.string().min(1),
  season: z.coerce.number().int().min(1).max(60).default(1),
});

/**
 * Episode list for a series.
 *
 * The provider decides where the list comes from. TMDB supplies episodes when
 * it is configured; the bundled development catalog carries its own episode
 * records. A provider with neither says so plainly instead of inventing
 * episodes.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = querySchema.parse(Object.fromEntries(url.searchParams.entries()));
    const ref = parseRef(query.id);
    if (!ref) return apiError('That title id is not valid.', 400);
    if (ref.kind !== 'series') return apiError('Only series have episodes.', 400);

    const provider = getCatalogProvider();

    const episodes = provider.episodes
      ? await provider.episodes(ref, query.season)
      : provider.isLive
        ? await tmdbEpisodes(ref.externalId, query.season)
        : null;

    if (!episodes) {
      return json({
        episodes: [],
        supported: false,
        reason:
          'This catalog provider does not publish episode lists, so none are shown rather than invented.',
      });
    }

    const titleId = makeTitleId(ref.providerId, 'series', ref.externalId);
    const withMedia = await Promise.all(
      episodes.map(async (episode) => {
        const sources = await mediaForEpisode(titleId, query.season, episode.episodeNumber);
        return { ...episode, playable: sources.length > 0 };
      }),
    );

    return json({ episodes: withMedia, supported: true });
  } catch (error) {
    if (error instanceof z.ZodError) return apiError('That request is not valid.', 422);
    return handleRouteError(error, 'episodes');
  }
}

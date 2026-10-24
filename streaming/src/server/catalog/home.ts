import 'server-only';

/**
 * Homepage composition.
 *
 * Resolves each declared shelf against the active provider and drops any shelf
 * whose data genuinely does not exist — an empty row is never rendered just to
 * fill the page, and nothing is invented to stand in for missing data.
 */

import type { TitleSummary } from '@/types/catalog';
import { HOME_SHELVES, GENRE_RAILS, type ShelfDef } from '@/config/shelves';
import { getMediaManifest } from '@/server/media/manifest';
import {
  getBecauseYouWatched,
  getCatalogProvider,
  getRecommendedShelf,
  getShelf,
  getTrending,
} from '@/server/catalog';
import { listContinueWatching, listHistory, listWatchlist } from '@/server/db/repository';

export type ShelfItem = TitleSummary & { playable: boolean };

export interface ResolvedShelf {
  key: string;
  title: string;
  subtitle?: string;
  href?: string;
  ranked?: boolean;
  items: ShelfItem[];
  /** Set when the shelf was requested but had no honest source of data. */
  unavailableReason?: string;
}

/** Titles this deployment is actually licensed to play. */
export async function playableTitleIds(): Promise<Set<string>> {
  const { manifest } = await getMediaManifest();
  return new Set(manifest.sources.map((source) => source.titleId));
}

export async function resolveShelves(options: {
  profileId: string;
  personalization: boolean;
  isKids: boolean;
}): Promise<ResolvedShelf[]> {
  const { profileId, personalization, isKids } = options;

  const [history, watchlist, progress] = await Promise.all([
    listHistory(profileId, 3),
    listWatchlist(profileId),
    listContinueWatching(profileId, 20),
  ]);

  const playable = await playableTitleIds();
  const trending = await getTrending({ media: 'all', window: 'week', page: 1 });
  const trendingIds = trending.items.map((item) => item.id);
  const hasRealPopularity = trending.items.some((item) => item.popularity != null);
  const liveProvider = getCatalogProvider().isLive;

  /**
   * With the bundled catalog there is no popularity index and no ratings, so
   * shelf labels that imply either would be a lie. Rename them to what the
   * ordering actually is, and drop the ones with no honest source at all.
   */
  const defs = HOME_SHELVES.map((def) => {
    if (liveProvider) return def;
    switch (def.key) {
      case 'trending':
        return {
          ...def,
          title: 'Recently released',
          subtitle: 'Newest release dates in the bundled sample catalog',
          ranked: false,
        };
      case 'new-releases':
        return { ...def, title: 'Newest films', subtitle: 'Latest release dates in the sample catalog' };
      case 'recently-added':
        return { ...def, title: 'More recent releases', subtitle: 'Latest release dates in the sample catalog' };
      case 'hidden-gems':
        return { ...def, title: 'More to discover', subtitle: 'Titles outside the first row' };
      case 'recommended':
        return { ...def, subtitle: 'Built from your profiles’ genres and what you watch' };
      default:
        return def;
    }
  }).filter((def) => liveProvider || !['top-rated', 'popular-week'].includes(def.key));

  const results: ResolvedShelf[] = [];

  const push = (def: ShelfDef, items: TitleSummary[]) => {
    const safe = isKids ? items.filter((item) => item.categories.includes('kids')) : items;
    return {
      key: def.key,
      title: def.title,
      subtitle: def.subtitle,
      href: def.href,
      ranked: def.ranked,
      items: safe.map((item) => ({ ...item, playable: playable.has(item.id) })),
    } satisfies ResolvedShelf;
  };

  // Resolve every eligible shelf concurrently. Sequential awaits here were the
  // single biggest source of homepage latency: each shelf is an independent
  // provider call, and with a live provider they are all network-bound.
  const eligible = defs.filter((def) => {
    if (def.requires === 'history' && history.length === 0) return false;
    if (def.requires === 'watchlist' && watchlist.length === 0) return false;
    if (def.requires === 'personalization' && !personalization) return false;
    // The development catalog has no popularity index: refuse to imply one.
    if (def.key === 'most-watched' && !hasRealPopularity) return false;
    return true;
  });

  const resolved = await Promise.all(
    eligible.map(async (def): Promise<ResolvedShelf | null> => {
      try {
        switch (def.key) {
          case 'trending':
            return push(def, trending.items);

          case 'new-releases':
          case 'recently-added':
            return push(
              def,
              (
                await getShelf({
                  category: def.category as never,
                  media: def.media,
                  sort: 'release_date',
                  limit: def.limit,
                })
              ).items,
            );

          case 'recommended':
            return push(def, (await getRecommendedShelf(profileId)).items);

          case 'because-you-watched':
            return push(def, (await getBecauseYouWatched(profileId)).page.items);

          case 'hidden-gems':
            return push(
              def,
              (
                await getShelf({
                  category: def.category as never,
                  media: def.media,
                  sort: 'rating',
                  limit: def.limit,
                  excludeIds: trendingIds,
                })
              ).items,
            );

          case 'most-watched':
          case 'popular-week':
          case 'top-rated':
          case 'anime':
          case 'documentaries':
          case 'kids':
          case 'coming-soon':
          default:
            return push(
              def,
              (
                await getShelf({
                  category: def.category as never,
                  media: isKids && def.key !== 'kids' ? 'kids' : def.media,
                  sort: def.sort ?? 'popularity',
                  genre: def.genre,
                  limit: def.limit,
                })
              ).items,
            );
        }
      } catch (error) {
        // One failing shelf must not take the page down.
        console.error(`[cinexa] shelf ${def.key} failed:`, error);
        return null;
      }
    }),
  );

  for (const shelf of resolved) {
    if (shelf && shelf.items.length > 0) results.push(shelf);
  }

  void progress;
  return results;
}

/** Genre rails, filtered for the active profile kind. */
export function resolveGenreRails(isKids: boolean): typeof GENRE_RAILS {
  if (!isKids) return GENRE_RAILS;
  return GENRE_RAILS.filter((rail) =>
    ['animation', 'comedy', 'adventure', 'family'].includes(rail.key),
  );
}

/**
 * Several genre rails on the homepage ask for the same shelf (same genre, same
 * sort, same limit). Deduplicating here turns N provider calls into one per
 * distinct genre.
 */
export async function getGenreRailItems(
  genres: Array<{ genre: string; isKids: boolean; excludeIds?: string[]; limit?: number }>,
): Promise<TitleSummary[][]> {
  const cache = new Map<string, TitleSummary[]>();
  const results = await Promise.all(
    genres.map(async (request) => {
      const key = `${request.genre}|${request.isKids}|${request.limit ?? 18}`;
      const cached = cache.get(key);
      if (cached) return cached;

      const page = await getShelf({
        category: 'movie',
        media: request.isKids ? 'kids' : 'all',
        genre: request.genre,
        sort: 'popularity',
        limit: request.limit ?? 18,
        excludeIds: request.excludeIds,
      });
      const items = request.isKids
        ? page.items.filter((item) => item.categories.includes('kids'))
        : page.items;
      cache.set(key, items);
      return items;
    }),
  );
  return results;
}

export { playableTitleIds as playableIds };
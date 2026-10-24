import 'server-only';

/**
 * Catalog service layer.
 *
 * Chooses the active provider and adds the product-level behaviour that sits
 * above it: caching, recommendation shaping, shelf composition and the honest
 * "no data" handling that keeps rows from rendering empty.
 */

import { cache } from 'react';
import { hasTmdbCredentials } from '@/server/env';
import { DevCatalogProvider } from './dev/provider';
import { TmdbCatalogProvider } from './tmdb/provider';
import {
  emptyPage,
  mediaKinds,
  parseTitleId,
  type CatalogProvider,
  type TitleRef,
} from './provider';
import type {
  CategoryKey,
  DiscoverQuery,
  MediaFilter,
  Page,
  SearchQuery,
  SearchResults,
  SortOption,
  TitleDetails,
  TitleSummary,
} from '@/types/catalog';
import { listFavorites, listHistory, listWatchlist, listContinueWatching } from '@/server/db/repository';
import { sleep } from '@/lib/cn';

let providerInstance: CatalogProvider | null = null;

export function getCatalogProvider(): CatalogProvider {
  if (!providerInstance) {
    providerInstance = hasTmdbCredentials() ? new TmdbCatalogProvider() : new DevCatalogProvider();
  }
  return providerInstance;
}

export function parseRef(titleId: string): TitleRef | null {
  return parseTitleId(titleId);
}

/** Deduplicate by id while preserving order. Prevents duplicate titles on append. */
export function dedupe<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

/**
 * Short-lived memo for provider reads requested with identical arguments in the
 * same burst — the hero, the shelves and the trending row all ask for the same
 * trending page. Entries expire in seconds so a catalog update is picked up
 * without a redeploy, and an in-flight promise is shared rather than repeated.
 */
const burstCache = new Map<string, { value: Promise<unknown>; expires: number }>();
const BURST_TTL_MS = 4000;

function burst<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = burstCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;
  const promise = load();
  burstCache.set(key, { value: promise, expires: Date.now() + BURST_TTL_MS });
  return promise;
}

// --- Rows ------------------------------------------------------------------

export async function getTrending(options: {
  media?: MediaFilter;
  window?: 'day' | 'week';
  page?: number;
}): Promise<Page<TitleSummary>> {
  const provider = getCatalogProvider();
  const media = options.media ?? 'all';
  const window = options.window ?? 'week';
  const page = options.page ?? 1;
  try {
    return await burst(`trending:${provider.id}:${media}:${window}:${page}`, () =>
      provider.trending({ media, window, page }),
    );
  } catch (error) {
    console.error('[cinexa] trending failed:', error);
    return emptyPage(page);
  }
}

export async function getShelf(options: {
  category: CategoryKey;
  media: MediaFilter;
  genre?: string;
  sort?: SortOption;
  page?: number;
  window?: 'day' | 'week';
  excludeIds?: string[];
  limit?: number;
}): Promise<Page<TitleSummary>> {
  const provider = getCatalogProvider();
  const page = options.page ?? 1;
  try {
    if (options.category === 'trending' as CategoryKey) {
      const trending = await provider.trending({
        media: options.media,
        window: options.window ?? 'week',
        page,
      });
      return {
        ...trending,
        items: applyLimit(removeExcluded(dedupe(trending.items), options.excludeIds), options.limit),
      };
    }
    const query: DiscoverQuery = {
      media: options.media,
      sort: options.sort ?? 'popularity',
      page,
      category: options.category,
      ...(options.genre ? { genreId: options.genre } : {}),
    };
    const result = await provider.discover(query);
    return {
      ...result,
      items: applyLimit(removeExcluded(dedupe(result.items), options.excludeIds), options.limit),
    };
  } catch (error) {
    console.error(`[cinexa] shelf ${options.category} failed:`, error);
    return emptyPage(page);
  }
}

function removeExcluded(items: TitleSummary[], excludeIds?: string[]): TitleSummary[] {
  if (!excludeIds || excludeIds.length === 0) return items;
  const exclude = new Set(excludeIds);
  return items.filter((item) => !exclude.has(item.id));
}

function applyLimit(items: TitleSummary[], limit?: number): TitleSummary[] {
  return limit ? items.slice(0, limit) : items;
}

// --- Browse, search, details ------------------------------------------------

export const discover = cache(async (query: DiscoverQuery): Promise<Page<TitleSummary>> => {
  try {
    const result = await getCatalogProvider().discover(query);
    return { ...result, items: dedupe(result.items) };
  } catch (error) {
    console.error('[cinexa] discover failed:', error);
    return emptyPage(query.page);
  }
});

export const searchCatalog = cache(async (query: SearchQuery): Promise<SearchResults> => {
  try {
    const result = await getCatalogProvider().search(query);
    return { ...result, titles: { ...result.titles, items: dedupe(result.titles.items) } };
  } catch (error) {
    console.error('[cinexa] search failed:', error);
    return {
      query: query.q,
      titles: emptyPage(query.page),
      people: [],
      peopleSupported: false,
    };
  }
});

export const getDetails = cache(async (titleId: string): Promise<TitleDetails | null> => {
  const ref = parseRef(titleId);
  if (!ref) return null;
  try {
    return await getCatalogProvider().details(ref);
  } catch (error) {
    console.error(`[cinexa] details for ${titleId} failed:`, error);
    return null;
  }
});

export async function getGenresForBothKinds() {
  const provider = getCatalogProvider();
  const [movies, series] = await Promise.all([
    provider.genres('movie').catch(() => []),
    provider.genres('series').catch(() => []),
  ]);
  return { movies, series };
}

// --- Personalisation --------------------------------------------------------

/**
 * First-pass recommendations.
 *
 * Genre weights come from (a) the profile's stated favourites and (b) genres of
 * everything the profile has watched, watchlisted or favourited. This is a
 * transparent, inspectable heuristic — not a trained model, and it is not
 * described as one anywhere in the UI.
 */
export async function getPreferredGenres(profileId: string): Promise<string[]> {
  const [watchlist, history, progress, favorites] = await Promise.all([
    listWatchlist(profileId),
    listHistory(profileId, 60),
    listProgressForProfile(profileId),
    listFavorites(profileId),
  ]);
  const weights = new Map<string, number>();
  const bump = (genres: string[], amount: number) => {
    for (const genre of genres) weights.set(genre, (weights.get(genre) ?? 0) + amount);
  };
  bump(
    (await getProfileFavouriteGenres(profileId)).map((genre) => genre.toLowerCase()),
    3,
  );
  bump(
    history.map((entry) => entry.snapshot.genres.map((genre) => genre.toLowerCase())).flat(),
    2,
  );
  bump(
    progress.map((entry) => entry.snapshot.genres.map((genre) => genre.toLowerCase())).flat(),
    1.5,
  );
  bump(
    watchlist.map((entry) => entry.genres.map((genre) => genre.toLowerCase())).flat(),
    1,
  );
  bump(
    favorites.map((entry) => entry.genres.map((genre) => genre.toLowerCase())).flat(),
    2,
  );
  return Array.from(weights.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([genre]) => genre);
}

let profileGenreLookup: ((profileId: string) => Promise<string[]>) | null = null;

function getProfileFavouriteGenres(profileId: string): Promise<string[]> {
  if (!profileGenreLookup) {
    profileGenreLookup = async (id: string) => {
      const { getProfile } = await import('@/server/db/repository');
      const profile = await getProfile(id);
      return profile?.favouriteGenres ?? [];
    };
  }
  return profileGenreLookup(profileId);
}

async function listProgressForProfile(profileId: string) {
  return listContinueWatching(profileId, 40);
}

export async function getRecommendedShelf(profileId: string): Promise<Page<TitleSummary>> {
  const genres = await getPreferredGenres(profileId);
  const watchedIds = await getInteractionIds(profileId);
  if (genres.length === 0) {
    const popular = await getShelf({ category: 'movie', media: 'all', limit: 18 });
    return popular;
  }
  const primary = genres[0]!;
  const page = await getShelf({
    category: 'movie',
    media: 'all',
    genre: primary,
    limit: 18,
    excludeIds: watchedIds,
  });
  if (page.items.length >= 6) return page;
  // Top up from a second preferred genre so the row is never half-empty.
  const secondary = genres[1];
  if (!secondary) return page;
  const extra = await getShelf({
    category: 'movie',
    media: 'all',
    genre: secondary,
    limit: 18,
    excludeIds: [...watchedIds, ...page.items.map((item) => item.id)],
  });
  return {
    ...page,
    items: [...page.items, ...extra.items].slice(0, 18),
  };
}

async function getInteractionIds(profileId: string): Promise<string[]> {
  const [watchlist, history, progress] = await Promise.all([
    listWatchlist(profileId),
    listHistory(profileId, 60),
    listProgressForProfile(profileId),
  ]);
  return [
    ...watchlist.map((item) => item.id),
    ...history.map((item) => item.titleId),
    ...progress.map((item) => item.titleId),
  ];
}

/** Because You Watched — uses the single most recent history entry's genres. */
export async function getBecauseYouWatched(profileId: string): Promise<{
  source: TitleSummary | null;
  page: Page<TitleSummary>;
}> {
  const history = await listHistory(profileId, 1);
  const source = history[0]?.snapshot ?? null;
  if (!source) return { source: null, page: emptyPage(1) };
  const genre = source.genres[0];
  const page = await getShelf({
    category: source.kind === 'movie' ? 'movie' : 'series',
    media: source.kind === 'movie' ? 'movie' : 'tv',
    ...(genre ? { genre } : {}),
    limit: 18,
    excludeIds: [source.id],
  });
  return { source: { ...toSummary(source) }, page };
}

function toSummary(snapshot: {
  id: string;
  title: string;
  kind: 'movie' | 'series';
  posterUrl: string | null;
  backdropUrl: string | null;
  year: number | null;
  releaseDate: string | null;
  genres: string[];
  runtimeMinutes: number | null;
  certification: string | null;
  categories: string[];
  overview: string;
}): TitleSummary {
  const parts = snapshot.id.split(':');
  const providerId = parts[0] ?? 'dev';
  const externalId = parts[2] ?? snapshot.id;
  return {
    id: snapshot.id,
    providerId,
    externalId,
    kind: snapshot.kind,
    title: snapshot.title,
    originalTitle: null,
    tagline: null,
    overview: snapshot.overview,
    year: snapshot.year,
    releaseDate: snapshot.releaseDate,
    posterUrl: snapshot.posterUrl,
    backdropUrl: snapshot.backdropUrl,
    genres: snapshot.genres,
    runtimeMinutes: snapshot.runtimeMinutes,
    certification: snapshot.certification,
    originalLanguage: null,
    voteAverage: null,
    voteCount: null,
    popularity: null,
    categories: snapshot.categories as TitleSummary['categories'],
    adult: false,
  };
}

/** Deliberately tiny delay used when a provider returns instantly, so skeletons are honest. */
export async function settle(ms = 0): Promise<void> {
  if (ms > 0) await sleep(ms);
}

export { mediaKinds };
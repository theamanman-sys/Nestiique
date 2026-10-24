import 'server-only';

/** Shared parsing for every browsable catalog page. */

import { discover } from '@/server/catalog';
import { playableTitleIds } from '@/server/catalog/home';
import { DEV_LANGUAGES } from '@/server/catalog/dev/dataset';
import type { CategoryKey, Genre, MediaFilter, Page, SortOption, TitleSummary } from '@/types/catalog';
import { getCatalogProvider } from '@/server/catalog';

export type RawSearchParams = Record<string, string | string[] | undefined>;

export function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export interface BrowseFilters {
  media: MediaFilter;
  genre?: string;
  year?: number;
  language?: string;
  region?: string;
  minRating?: number;
  sort: SortOption;
  category?: CategoryKey;
  page: number;
}

export function parseFilters(params: RawSearchParams): BrowseFilters {
  const yearRaw = Number.parseInt(first(params.year), 10);
  const ratingRaw = Number.parseFloat(first(params.minRating));
  const mediaRaw = first(params.media);
  const sortRaw = first(params.sort);
  const categoryRaw = first(params.category) as CategoryKey | '';

  const media: MediaFilter = (
    ['all', 'movie', 'tv', 'anime', 'kids', 'documentary'].includes(mediaRaw) ? mediaRaw : 'all'
  ) as MediaFilter;
  const sort: SortOption = (
    ['popularity', 'rating', 'release_date', 'title', 'revenue'].includes(sortRaw)
      ? sortRaw
      : 'popularity'
  ) as SortOption;

  const categories: readonly CategoryKey[] = [
    'movie',
    'series',
    'anime',
    'animation-movie',
    'animation-series',
    'reality',
    'miniseries',
    'kdrama',
    'international',
    'standup',
    'documentary',
    'kids',
    'coming-soon',
  ] as const;

  const pageRaw = Number.parseInt(first(params.page), 10);
  const matchedCategory: CategoryKey | undefined = categories.includes(categoryRaw as CategoryKey)
    ? (categoryRaw as CategoryKey)
    : undefined;

  return {
    media,
    sort,
    ...(first(params.genre) ? { genre: first(params.genre) } : {}),
    ...(Number.isFinite(yearRaw) && yearRaw > 1870 ? { year: yearRaw } : {}),
    ...(first(params.language) ? { language: first(params.language) } : {}),
    ...(first(params.region) ? { region: first(params.region) } : {}),
    ...(Number.isFinite(ratingRaw) && ratingRaw > 0 ? { minRating: ratingRaw } : {}),
    ...(matchedCategory ? { category: matchedCategory } : {}),
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? Math.min(pageRaw, 100) : 1,
  };
}

export interface CatalogPageData {
  genres: Genre[];
  languages: Array<{ code: string; name: string }>;
  page: Page<TitleSummary & { playable: boolean }>;
  providerLabel: string;
  isLiveProvider: boolean;
}

export async function loadCatalogPage(
  filters: BrowseFilters,
  options: { isKids: boolean } = { isKids: false },
): Promise<CatalogPageData> {
  const provider = getCatalogProvider();
  const [movies, series, result, playable] = await Promise.all([
    provider.genres('movie').catch(() => [] as Genre[]),
    provider.genres('series').catch(() => [] as Genre[]),
    discover({
      media: filters.media,
      sort: filters.sort,
      page: filters.page,
      ...(filters.genre ? { genreId: filters.genre } : {}),
      ...(filters.year ? { year: filters.year } : {}),
      ...(filters.language ? { language: filters.language } : {}),
      ...(filters.region ? { region: filters.region } : {}),
      ...(filters.minRating ? { minRating: filters.minRating } : {}),
      ...(filters.category ? { category: filters.category } : {}),
    }),
    playableTitleIds(),
  ]);

  const seen = new Set<number>();
  const genres: Genre[] = [];
  for (const genre of [...movies, ...series]) {
    if (seen.has(genre.id)) continue;
    seen.add(genre.id);
    genres.push(genre);
  }

  let items = result.items.map((title) => ({
    ...title,
    playable: playable.has(title.id),
  }));

  // The kids profile gate: only family-tagged titles are ever reachable.
  if (options.isKids && filters.media !== 'kids') {
    items = items.filter((item) => item.categories.includes('kids'));
  }

  return {
    genres,
    languages: DEV_LANGUAGES,
    page: { ...result, items },
    providerLabel: provider.label,
    isLiveProvider: provider.isLive,
  };
}
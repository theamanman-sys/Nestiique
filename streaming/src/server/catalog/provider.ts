import 'server-only';

/**
 * Catalog provider abstraction.
 *
 * The UI only ever talks to `CatalogProvider`. Swapping TMDB for another
 * metadata API — or for a self-hosted library served by `db/schema.sql` — means
 * writing one new class and registering it in `src/server/catalog/index.ts`.
 *
 * IMPORTANT: a metadata API describes films. It does **not** grant the right to
 * stream them. Playback and downloads are resolved separately through the media
 * manifest (`src/server/media/manifest.ts`), which only lists media this
 * deployment is actually licensed to serve.
 */

import type {
  DiscoverQuery,
  EpisodeSummary,
  Genre,
  MediaFilter,
  Page,
  SearchQuery,
  SearchResults,
  SeasonSummary,
  TitleDetails,
  TitleKind,
  TitleSummary,
} from '@/types/catalog';

export interface TitleRef {
  providerId: string;
  kind: TitleKind;
  externalId: string;
}

export interface TrendingOptions {
  media: MediaFilter;
  /** `day` or `week` when the provider supports windows. */
  window?: 'day' | 'week';
  page: number;
}

export interface CatalogProvider {
  readonly id: string;
  readonly label: string;
  /** False when this provider runs on bundled development data. */
  readonly isLive: boolean;
  /** Multipliers used to pace pagination so scroll feels immediate but stays cheap. */
  readonly pageDelayMs: number;

  genres(kind: TitleKind): Promise<Genre[]>;
  trending(options: TrendingOptions): Promise<Page<TitleSummary>>;
  discover(query: DiscoverQuery): Promise<Page<TitleSummary>>;
  search(query: SearchQuery): Promise<SearchResults>;
  details(ref: TitleRef): Promise<TitleDetails>;
  similar(ref: TitleRef, page: number): Promise<Page<TitleSummary>>;
  /** True when the provider can enumerate unreleased titles. */
  supportsUpcoming(): boolean;
  /**
   * Episode list for a series. Optional: providers without episode records
   * simply omit it, and the API answers `supported: false` instead of
   * inventing episodes.
   */
  episodes?(ref: TitleRef, seasonNumber: number): Promise<EpisodeSummary[]>;
  /** The seasons a series has. Optional, for the same reason. */
  seasons?(ref: TitleRef): Promise<SeasonSummary[]>;
}

/** `tmdb:movie:603` → `{ providerId: 'tmdb', kind: 'movie', externalId: '603' }` */
export function parseTitleId(id: string): TitleRef | null {
  const parts = id.split(':');
  if (parts.length !== 3) return null;
  const [providerId, kind, externalId] = parts as [string, string, string];
  if (!providerId || !externalId) return null;
  if (kind !== 'movie' && kind !== 'series') return null;
  return { providerId, kind, externalId };
}

export function makeTitleId(providerId: string, kind: TitleKind, externalId: string): string {
  return `${providerId}:${kind}:${externalId}`;
}

export function emptyPage(page = 1): Page<TitleSummary> {
  return { items: [], page, totalPages: page, cursor: null, hasMore: false };
}

/** Map a `MediaFilter` onto provider-native media kinds. */
export function mediaKinds(media: MediaFilter): TitleKind[] {
  switch (media) {
    case 'movie':
      return ['movie'];
    case 'tv':
    case 'anime':
    case 'kids':
    case 'documentary':
      return ['series'];
    case 'all':
    default:
      return ['movie', 'series'];
  }
}

import 'server-only';

/**
 * Development catalog provider.
 *
 * Implements the full `CatalogProvider` interface against the bundled dataset so
 * the product is fully usable with zero credentials. Ordering rules are stated
 * plainly rather than pretending to be popularity data:
 *
 *  - "Trending"  = most recently released in the dataset (not a live index).
 *  - "Popularity" ordering is unavailable, so it degrades to release date.
 *  - Ratings and review counts are `null` — never fabricated.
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
import { emptyPage, makeTitleId, type CatalogProvider, type TitleRef, type TrendingOptions } from '../provider';
import { mediaForTitle, verifyRenditions } from '@/server/media/manifest';
import { DEV_TITLES, GENRE_ORDER, type DevTitle } from './dataset';
import { languageName } from '@/lib/format';

const GENRE_ID_BASE = 9000;
const PAGE_SIZE = 20;
const TRENDING_PAGE_SIZE = 18;

function genreId(name: string): number {
  const index = GENRE_ORDER.indexOf(name as (typeof GENRE_ORDER)[number]);
  return index >= 0 ? GENRE_ID_BASE + index : GENRE_ID_BASE + 900;
}

function genreSlug(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '-');
}

const DEV_GENRES: Genre[] = [
  ...GENRE_ORDER.map((name) => ({ id: genreId(name), name, slug: genreSlug(name) })),
  ...Array.from(new Set(DEV_TITLES.flatMap((entry) => entry.genres)))
    .filter((name) => !(GENRE_ORDER as readonly string[]).includes(name))
    .map((name) => ({ id: genreId(name), name, slug: genreSlug(name) })),
];

function slugToGenre(slug: string): string | null {
  const found = DEV_GENRES.find((genre) => genre.slug === slug || genre.name === slug);
  return found ? found.name : null;
}

function categoriesFor(entry: DevTitle): TitleSummary['categories'] {
  const categories = new Set(entry.categories);
  const genres = new Set(entry.genres);
  if (genres.has('Animation')) {
    categories.add('animation');
    if (entry.language === 'ja') categories.add('anime');
  }
  if (genres.has('Documentary')) categories.add('documentary');
  return Array.from(categories);
}

/** The generated artwork for a title, as site-relative paths. */
export function posterPathFor(slug: string): string {
  return `/art/posters/${slug}.svg`;
}

export function backdropPathFor(slug: string): string {
  return `/art/backdrops/${slug}.svg`;
}

export function billboardPathFor(slug: string): string {
  return `/art/billboards/${slug}.svg`;
}

export function stillPathFor(slug: string, seasonNumber: number, episodeNumber: number): string {
  return `/art/stills/${slug}-s${seasonNumber}e${episodeNumber}.svg`;
}

function toSummary(entry: DevTitle): TitleSummary {
  return {
    id: makeTitleId('dev', entry.kind, entry.slug),
    providerId: 'dev',
    externalId: entry.slug,
    kind: entry.kind,
    title: entry.title,
    originalTitle: null,
    tagline: null,
    overview: entry.overview,
    year: entry.year,
    releaseDate: entry.releaseDate,
    posterUrl: posterPathFor(entry.slug),
    backdropUrl: backdropPathFor(entry.slug),
    genres: entry.genres,
    runtimeMinutes: entry.runtimeMinutes,
    certification: null,
    originalLanguage: entry.language,
    voteAverage: null,
    voteCount: null,
    popularity: null,
    categories: categoriesFor(entry),
    adult: entry.adult ?? false,
  };
}

/**
 * Group a series' episodes into seasons.
 *
 * The dataset stores episodes flat, so the seasons are derived from the
 * episode numbers that actually exist — nothing is invented.
 */
export function seasonsFor(entry: DevTitle): SeasonSummary[] {
  const episodes = entry.episodes ?? [];
  if (episodes.length === 0) return [];

  const grouped = new Map<number, typeof episodes>();
  for (const episode of episodes) {
    const bucket = grouped.get(episode.seasonNumber);
    if (bucket) bucket.push(episode);
    else grouped.set(episode.seasonNumber, [episode]);
  }

  return Array.from(grouped.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([seasonNumber, list]) => {
      const sorted = [...list].sort((a, b) => a.episodeNumber - b.episodeNumber);
      const airDates = sorted
        .map((episode) => episode.airDate)
        .filter((date): date is string => Boolean(date))
        .sort();
      return {
        id: makeTitleId('dev', 'series', `${entry.slug}-s${seasonNumber}`),
        seasonNumber,
        name: `Season ${seasonNumber}`,
        overview: `${sorted.length} episode${sorted.length === 1 ? '' : 's'}`,
        airDate: airDates[0] ?? null,
        posterUrl: posterPathFor(entry.slug),
        episodeCount: sorted.length,
      };
    });
}

function matchesMedia(entry: DevTitle, media: MediaFilter): boolean {
  switch (media) {
    case 'all':
      return true;
    case 'movie':
      return entry.kind === 'movie';
    case 'tv':
      return entry.kind === 'series' && !entry.categories.includes('anime') && !entry.categories.includes('miniseries');
    case 'anime':
      return entry.categories.includes('anime');
    case 'kids':
      return entry.categories.includes('kids');
    case 'documentary':
      return entry.categories.includes('documentary');
    default:
      return true;
  }
}

type Comparator<T> = (a: T, b: T) => number;

const byReleaseDesc: Comparator<DevTitle> = (a, b) => b.releaseDate.localeCompare(a.releaseDate);
const byTitleAsc: Comparator<DevTitle> = (a, b) => a.title.localeCompare(b.title);
const byRatingDesc: Comparator<DevTitle> = (a, b) => a.year - b.year;

function paginate<T>(items: T[], page: number, pageSize: number): Page<T> {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    items: slice,
    page: safePage,
    totalPages,
    cursor: safePage < totalPages ? String(safePage + 1) : null,
    hasMore: safePage < totalPages,
  };
}

export class DevCatalogProvider implements CatalogProvider {
  readonly id = 'dev';
  readonly label = 'Development catalog (offline sample)';
  readonly isLive = false;
  readonly pageDelayMs = 45;

  private entries: DevTitle[];

  constructor(entries: DevTitle[] = DEV_TITLES) {
    this.entries = entries;
  }

  async genres(kind: TitleKind): Promise<Genre[]> {
    const present = new Set(
      this.entries.filter((entry) => entry.kind === kind).flatMap((entry) => entry.genres),
    );
    const known = DEV_GENRES.filter((genre) => present.has(genre.name));
    const extra = Array.from(present)
      .filter((name) => !known.some((genre) => genre.name === name))
      .map((name) => ({ id: genreId(name), name, slug: genreSlug(name) }));
    return [...known, ...extra];
  }

  async trending(options: TrendingOptions): Promise<Page<TitleSummary>> {
    await delay(this.pageDelayMs);
    const filtered = this.entries
      .filter((entry) => matchesMedia(entry, options.media))
      .sort(byReleaseDesc);
    const page = paginate(filtered, options.page, TRENDING_PAGE_SIZE);
    return { ...page, items: page.items.map(toSummary) };
  }

  async discover(query: DiscoverQuery): Promise<Page<TitleSummary>> {
    await delay(this.pageDelayMs);
    const genre = query.genreId ? slugToGenre(String(query.genreId)) : null;
    const genreList = query.withGenres
      ?.split(',')
      .map((value) => slugToGenre(value.trim()))
      .filter((value): value is string => Boolean(value));

    let filtered = this.entries.filter((entry) => {
      if (!matchesMedia(entry, query.media)) return false;
      if (genre && !entry.genres.includes(genre)) return false;
      if (genreList && genreList.length > 0) {
        if (!genreList.every((value) => entry.genres.includes(value))) return false;
      }
      if (query.year && entry.year !== query.year) return false;
      if (query.yearGte && entry.year < query.yearGte) return false;
      if (query.yearLte && entry.year > query.yearLte) return false;
      if (query.language && entry.language !== query.language) return false;
      if (query.minRating) return false; // no ratings exist in this catalog — never fake a match
      return true;
    });

    const comparator =
      query.sort === 'title'
        ? byTitleAsc
        : query.sort === 'rating'
          ? byRatingDesc
          : query.sort === 'release_date'
            ? byReleaseDesc
            : byReleaseDesc; // "popularity" is unavailable offline → release date
    filtered = [...filtered].sort(comparator);

    const page = paginate(filtered, query.page, PAGE_SIZE);
    return { ...page, items: page.items.map(toSummary) };
  }

  async search(query: SearchQuery): Promise<SearchResults> {
    await delay(this.pageDelayMs);
    const needle = query.q.trim().toLowerCase();
    if (!needle) {
      return { query: query.q, titles: emptyPage(1), people: [], peopleSupported: false };
    }
    const terms = needle.split(/\s+/).filter(Boolean);

    const matched = this.entries.filter((entry) => {
      if (!matchesMedia(entry, query.media)) return false;
      if (query.year && entry.year !== query.year) return false;
      if (query.language && entry.language !== query.language) return false;
      if (query.minRating) return false;
      const haystack = [
        entry.title,
        entry.overview,
        entry.genres.join(' '),
        entry.categories.join(' '),
        // Both the readable name ("Japanese") and the code ("ja"), so a viewer
        // can search by either.
        languageName(entry.language),
        entry.language,
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });

    const sorted = [...matched].sort(byReleaseDesc);
    const page = paginate(sorted, query.page, PAGE_SIZE);
    return {
      query: query.q,
      titles: { ...page, items: page.items.map(toSummary) },
      // The development catalog holds no people records. Saying so is better
      // than returning an empty list that looks like a failed search.
      people: [],
      peopleSupported: false,
    };
  }

  async similar(ref: TitleRef, page: number): Promise<Page<TitleSummary>> {
    await delay(this.pageDelayMs);
    const source = this.entries.find((entry) => entry.slug === ref.externalId);
    if (!source) return emptyPage(page);
    const scored = this.entries
      .filter((entry) => entry.slug !== source.slug)
      .map((entry) => {
        const shared = entry.genres.filter((genre) => source.genres.includes(genre)).length;
        const sameKind = entry.kind === source.kind ? 1 : 0;
        const sameLanguage = entry.language === source.language ? 0.5 : 0;
        return { entry, score: shared * 2 + sameKind + sameLanguage };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || byReleaseDesc(a.entry, b.entry))
      .map((item) => item.entry);
    const result = paginate(scored, page, 12);
    return { ...result, items: result.items.map(toSummary) };
  }

  async details(ref: TitleRef): Promise<TitleDetails> {
    const entry = this.entries.find((item) => item.slug === ref.externalId);
    if (!entry) throw new Error(`Unknown title: ${ref.externalId}`);
    const titleId = makeTitleId('dev', entry.kind, entry.slug);
    const sources = await mediaForTitle(titleId);
    const media = await Promise.all(
      sources.map(async (source) => ({
        ...source,
        renditions: await verifyRenditions(source.renditions),
      })),
    );

    const similarPage = await this.similar(ref, 1);

    return {
      ...toSummary(entry),
      status: 'Released',
      taglineUrl: null,
      homepage: null,
      // The development dataset has no cast or crew records; nothing is invented.
      cast: [],
      crew: [],
      seasons: seasonsFor(entry),
      similar: similarPage.items,
      availability: {
        status: media.length > 0 ? 'available' : 'not-licensed',
        message:
          media.length > 0
            ? null
            : 'This deployment has no licensed stream for this title. Metadata is shown for browsing only.',
        media,
      },
    };
  }

  /**
   * The episode list for a series.
   *
   * The development dataset *does* carry season and episode records, so they
   * are returned here rather than being invented at the UI layer.
   */
  async episodes(ref: TitleRef, seasonNumber: number): Promise<EpisodeSummary[]> {
    const entry = this.entries.find((item) => item.slug === ref.externalId);
    if (!entry) return [];
    return (entry.episodes ?? [])
      .filter((episode) => episode.seasonNumber === seasonNumber)
      .sort((a, b) => a.episodeNumber - b.episodeNumber)
      .map((episode) => ({
        id: makeTitleId('dev', 'series', `${entry.slug}-s${episode.seasonNumber}e${episode.episodeNumber}`),
        seasonNumber: episode.seasonNumber,
        episodeNumber: episode.episodeNumber,
        name: episode.name,
        overview: episode.overview,
        runtimeMinutes: episode.runtimeMinutes,
        airDate: episode.airDate,
        stillUrl: stillPathFor(entry.slug, episode.seasonNumber, episode.episodeNumber),
        voteAverage: null,
      }));
  }

  /** The seasons a series actually has. */
  async seasons(ref: TitleRef): Promise<SeasonSummary[]> {
    const entry = this.entries.find((item) => item.slug === ref.externalId);
    if (!entry) return [];
    return seasonsFor(entry);
  }

  supportsUpcoming(): boolean {
    // The dataset contains released titles only. Nothing is presented as
    // "coming soon" unless a provider actually says so.
    return false;
  }
}

function delay(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

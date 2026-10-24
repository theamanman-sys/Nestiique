import 'server-only';

/**
 * TMDB catalog provider.
 *
 * Genre ids are resolved by *name* against the provider's own genre-list
 * endpoints rather than hardcoded, so the navigation only ever offers genres this
 * provider actually has. Shelves that TMDB cannot express honestly (for example
 * "mini-series") are reported as unsupported instead of being faked.
 */

import type {
  CategoryKey,
  ContentCategory,
  Credit,
  DiscoverQuery,
  EpisodeSummary,
  Genre,
  MediaFilter,
  Page,
  SearchQuery,
  SearchResults,
  SeasonSummary,
  SortOption,
  TitleDetails,
  TitleKind,
  TitleSummary,
} from '@/types/catalog';
import {
  emptyPage,
  makeTitleId,
  type CatalogProvider,
  type TitleRef,
  type TrendingOptions,
} from '../provider';
import { mediaForTitle, mediaForEpisode, verifyRenditions } from '@/server/media/manifest';
import {
  imagePath,
  num,
  str,
  strArray,
  tmdbFetch,
  type Json,
  type PagedResult,
} from './client';

const REVALIDATE = 60 * 30;
const SHORT_REVALIDATE = 60 * 5;
const PAGE_SIZE = 20;

/** TMDB keyword ids used for shelves the genre list cannot express. */
const KEYWORDS = {
  anime: 210024,
} as const;

type MediaPath = 'movie' | 'tv';

function pathFor(kind: TitleKind): MediaPath {
  return kind === 'movie' ? 'movie' : 'tv';
}

const SORT_MAP: Record<SortOption, { movie: string; tv: string }> = {
  popularity: { movie: 'popularity.desc', tv: 'popularity.desc' },
  rating: { movie: 'vote_average.desc', tv: 'vote_average.desc' },
  release_date: { movie: 'primary_release_date.desc', tv: 'first_air_date.desc' },
  title: { movie: 'title.asc', tv: 'name.asc' },
  revenue: { movie: 'revenue.desc', tv: 'popularity.desc' },
};

/** Resolution floors that stop unrated filler from outranking real films. */
const RATING_FLOOR: Record<SortOption, number> = {
  popularity: 0,
  rating: 100,
  release_date: 0,
  title: 0,
  revenue: 0,
};

function categoriesFrom(record: Json, kind: TitleKind): ContentCategory[] {
  const categories = new Set<ContentCategory>();
  const genres = genreNames(record);
  const originCountry = strArray(record.origin_country).map((code) => code.toUpperCase());
  const language = str(record.original_language)?.toLowerCase() ?? '';

  if (genres.includes('animation')) categories.add('animation');
  if (genres.includes('documentary')) categories.add('documentary');
  if (genres.includes('reality')) categories.add('reality');
  if (kind === 'series') categories.add('series');
  if (language === 'ja' && genres.includes('animation')) categories.add('anime');
  if (language === 'ko') categories.add('kdrama');
  if (originCountry.includes('JP') && genres.includes('animation')) categories.add('anime');
  return Array.from(categories);
}

function genreNames(record: Json): string[] {
  const genres = record.genres;
  if (Array.isArray(genres)) {
    return genres
      .map((genre) => str((genre as Json)?.name))
      .filter((name): name is string => Boolean(name));
  }
  if (typeof genres === 'string') return genres.split(',').map((name) => name.trim()).filter(Boolean);
  return [];
}

function mapSummary(record: Json, kind: TitleKind): TitleSummary {
  const title = str(record.title) ?? str(record.name) ?? str(record.original_title) ?? str(record.original_name) ?? 'Untitled';
  const date = str(record.release_date) ?? str(record.first_air_date) ?? null;
  const overview = str(record.overview) ?? '';
  const voteAverage = num(record.vote_average);
  return {
    id: makeTitleId('tmdb', kind, String(record.id)),
    providerId: 'tmdb',
    externalId: String(record.id),
    kind,
    title,
    originalTitle: str(record.original_title) ?? str(record.original_name),
    tagline: str(record.tagline),
    overview,
    year: date ? Number(date.slice(0, 4)) || null : null,
    releaseDate: date,
    posterUrl: imagePath(record.poster_path, 'original'),
    backdropUrl: imagePath(record.backdrop_path, 'original'),
    genres: genreNames(record),
    runtimeMinutes: kind === 'movie' ? num(record.runtime) : null,
    certification: null,
    originalLanguage: str(record.original_language),
    // TMDB scores a title 0 when nobody has rated it; that is "unknown", not 0/10.
    voteAverage: voteAverage && voteAverage > 0 ? voteAverage : null,
    voteCount: num(record.vote_count),
    popularity: num(record.popularity),
    categories: categoriesFrom(record, kind),
    adult: record.adult === true,
  };
}

export class TmdbCatalogProvider implements CatalogProvider {
  readonly id = 'tmdb';
  readonly label = 'TMDB (metadata and artwork)';
  readonly isLive = true;
  readonly pageDelayMs = 0;

  private genreCache = new Map<MediaPath, Promise<Genre[]>>();

  async genres(kind: TitleKind): Promise<Genre[]> {
    const path = pathFor(kind);
    if (!this.genreCache.has(path)) {
      this.genreCache.set(
        path,
        tmdbFetch<Json>('/genre/' + path + '/list', {}, REVALIDATE).then((response) =>
          (Array.isArray(response.genres) ? (response.genres as Json[]) : [])
            .map((genre) => ({
              id: num(genre.id) ?? 0,
              name: str(genre.name) ?? 'Unknown',
              slug: slugify(str(genre.name) ?? ''),
            }))
            .filter((genre) => genre.id > 0),
        ),
      );
    }
    return this.genreCache.get(path) as Promise<Genre[]>;
  }

  private async genreIdFor(kind: TitleKind, slugOrName: string): Promise<number | null> {
    const genres = await this.genres(kind);
    const needle = slugOrName.toLowerCase();
    const found = genres.find(
      (genre) => genre.slug === needle || genre.name.toLowerCase() === needle,
    );
    return found ? found.id : null;
  }

  async trending(options: TrendingOptions): Promise<Page<TitleSummary>> {
    const window = options.window === 'day' ? 'day' : 'week';
    const kinds: TitleKind[] = mediaKindsFor(options.media);
    if (kinds.length === 2) {
      const [movies, shows] = await Promise.all([
        this.fetchTrending('movie', window, options.page),
        this.fetchTrending('tv', window, options.page),
      ]);
      const merged = [...movies, ...shows].sort(
        (a, b) => (b.popularity ?? 0) - (a.popularity ?? 0),
      );
      const hasMore = movies.length + shows.length >= 2 * PAGE_SIZE;
      return {
        items: merged,
        page: options.page,
        totalPages: hasMore ? options.page + 1 : options.page,
        cursor: hasMore ? String(options.page + 1) : null,
        hasMore,
      };
    }
    const items = await this.fetchTrending(pathFor(kinds[0]!), window, options.page);
    const hasMore = items.length >= 18;
    return {
      items,
      page: options.page,
      totalPages: hasMore ? options.page + 1 : options.page,
      cursor: hasMore ? String(options.page + 1) : null,
      hasMore,
    };
  }

  private async fetchTrending(path: MediaPath, window: 'day' | 'week', page: number) {
    const response = await tmdbFetch<PagedResult<Json>>(
      `/trending/${path}/${window}`,
      { page },
      SHORT_REVALIDATE,
    );
    return response.results.map((record) => mapSummary(record, path === 'movie' ? 'movie' : 'series'));
  }

  async discover(query: DiscoverQuery): Promise<Page<TitleSummary>> {
    const kind: TitleKind = query.media === 'movie' ? 'movie' : 'series';
    const params = await this.buildParams(query, kind);
    const path = pathFor(kind);
    const response = await tmdbFetch<PagedResult<Json>>(`/discover/${path}`, params, REVALIDATE);
    const items = response.results.map((record) => mapSummary(record, kind));
    return {
      items,
      page: response.page,
      totalPages: response.total_pages,
      cursor: response.page < response.total_pages ? String(response.page + 1) : null,
      hasMore: response.page < response.total_pages,
    };
  }

  private async buildParams(query: DiscoverQuery, kind: TitleKind) {
    const path = pathFor(kind);
    const sort = SORT_MAP[query.sort]?.[path] ?? 'popularity.desc';
    const params: Record<string, string | number | boolean | undefined> = {
      page: query.page,
      sort_by: sort,
      include_adult: false,
      'vote_count.gte': RATING_FLOOR[query.sort] > 0 ? RATING_FLOOR[query.sort] : query.minVoteCount,
    };

    if (query.minRating) params['vote_average.gte'] = query.minRating;

    const genreIds: string[] = [];
    if (query.genreId) {
      const id = await this.resolveGenre(kind, String(query.genreId));
      if (id) genreIds.push(id);
    }
    if (query.withGenres) {
      const resolved = await Promise.all(
        query.withGenres.split(',').map((value) => this.resolveGenre(kind, value)),
      );
      genreIds.push(...resolved.filter((value): value is string => Boolean(value)));
    }
    const categoryGenre = await this.categoryGenre(kind, query.category);
    if (categoryGenre) genreIds.push(categoryGenre);
    if (genreIds.length > 0) params.with_genres = Array.from(new Set(genreIds)).join('|');

    if (query.year) {
      params[path === 'movie' ? 'primary_release_year' : 'first_air_date_year'] = query.year;
    }
    if (query.yearGte || query.yearLte) {
      const gte = path === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte';
      const lte = path === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte';
      if (query.yearGte) params[gte] = `${query.yearGte}-01-01`;
      if (query.yearLte) params[lte] = `${query.yearLte}-12-31`;
    }
    if (query.language) {
      if (query.category === 'anime' || query.category === 'kdrama') {
        params.with_original_language = query.language;
      } else if (kind === 'movie') {
        params.with_original_language = query.language;
      } else {
        params.with_original_language = query.language;
      }
    }
    if (query.category === 'anime') {
      params.with_keywords = String(KEYWORDS.anime);
      if (!query.language) params.with_origin_country = 'JP';
    }
    if (query.category === 'kdrama' && !query.language) {
      params.with_origin_country = 'KR';
    }
    if (query.category === 'coming-soon') {
      // "Coming soon" means: has a future release date. Never a guess.
      const today = new Date().toISOString().slice(0, 10);
      params[path === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte'] = today;
      params.sort_by = path === 'movie' ? 'primary_release_date.asc' : 'first_air_date.asc';
      delete params['vote_count.gte'];
    }
    if (query.category === 'international' && query.region) {
      params.with_origin_country = query.region.toUpperCase();
    }
    return params;
  }

  private async resolveGenre(kind: TitleKind, value: string): Promise<string | null> {
    if (/^\d+$/.test(value)) return value;
    const id = await this.genreIdFor(kind, value);
    return id ? String(id) : null;
  }

  /** Resolve the provider genre a curated shelf needs, by name. */
  private async categoryGenre(kind: TitleKind, category?: CategoryKey): Promise<string | null> {
    if (!category) return null;
    const wanted: Record<string, string[]> = {
      animation: ['animation'],
      documentary: ['documentary'],
      kids: ['family', 'kids'],
      reality: ['reality'],
      standup: ['comedy'],
      series: ['kids'],
    };
    if (category === 'animation-series' || category === 'animation-movie') {
      return this.resolveGenre(kind, 'animation');
    }
    const names = wanted[category];
    if (!names) return null;
    for (const name of names) {
      const id = await this.genreIdFor(kind, name);
      if (id) return String(id);
    }
    return null;
  }

  async search(query: SearchQuery): Promise<SearchResults> {
    const trimmed = query.q.trim();
    if (!trimmed) {
      return { query: query.q, titles: emptyPage(1), people: [], peopleSupported: false };
    }
    const includeKind =
      query.media === 'movie' ? 'movie' : query.media === 'tv' || query.media === 'anime' || query.media === 'kids' || query.media === 'documentary' ? 'tv' : null;

    const path = includeKind ?? 'multi';
    const response = await tmdbFetch<PagedResult<Json>>(
      `/search/${path}`,
      {
        query: trimmed,
        page: query.page,
        include_adult: false,
        ...(query.year ? (path === 'movie' ? { primary_release_year: query.year } : { first_air_date_year: query.year }) : {}),
        ...(query.language ? { with_original_language: query.language } : {}),
        ...(query.minRating ? { 'vote_average.gte': query.minRating } : {}),
      },
      SHORT_REVALIDATE,
    );

    const results = response.results;
    const people = results
      .filter((record) => record.media_type === 'person')
      .slice(0, 8)
      .map((record) => ({
        id: String(record.id),
        name: str(record.name) ?? 'Unknown',
        role: knownFor(record) ?? 'Cast or crew',
        profileUrl: imagePath(record.profile_path, 'w185'),
      }));

    const titles = results
      .filter((record) => record.media_type === 'movie' || record.media_type === 'tv')
      .map((record) =>
        mapSummary(record, record.media_type === 'movie' ? 'movie' : 'series'),
      )
      .filter((summary) => matchesMedia(summary, query.media))
      .filter((summary) => (query.year ? summary.year === query.year : true))
      .filter((summary) => (query.minRating ? (summary.voteAverage ?? 0) >= query.minRating : true));

    const hasMore = response.page < response.total_pages;
    return {
      query: query.q,
      titles: {
        items: titles,
        page: response.page,
        totalPages: response.total_pages,
        cursor: hasMore ? String(response.page + 1) : null,
        hasMore,
      },
      people,
      peopleSupported: true,
    };
  }

  async similar(ref: TitleRef, page: number): Promise<Page<TitleSummary>> {
    const path = pathFor(ref.kind);
    const response = await tmdbFetch<PagedResult<Json>>(
      `/${path}/${ref.externalId}/similar`,
      { page },
      REVALIDATE,
    );
    const kind: TitleKind = path === 'movie' ? 'movie' : 'series';
    const items = response.results.map((record) => mapSummary(record, kind));
    return {
      items,
      page: response.page,
      totalPages: response.total_pages,
      cursor: response.page < response.total_pages ? String(response.page + 1) : null,
      hasMore: response.page < response.total_pages,
    };
  }

  async details(ref: TitleRef): Promise<TitleDetails> {
    const path = pathFor(ref.kind);
    const append = 'credits,videos,similar';
    const response = await tmdbFetch<Json>(`/${path}/${ref.externalId}`, { append_to_response: append }, REVALIDATE);
    const summary = mapSummary(response, ref.kind);
    const credits = readCredits(response.credits, summary.posterUrl);
    const titleId = makeTitleId('tmdb', ref.kind, ref.externalId);
    const media = await Promise.all(
      (await mediaForTitle(titleId)).map(async (source) => ({
        ...source,
        renditions: await verifyRenditions(source.renditions),
      })),
    );

    const similarPage = await this.similar(ref, 1);

    return {
      ...summary,
      // TMDB exposes US certification inside release_dates / content_ratings.
      certification: ref.kind === 'movie' ? readMovieCertification(response) : readTvCertification(response),
      status: str(response.status),
      taglineUrl: null,
      homepage: str(response.homepage),
      cast: credits.cast,
      crew: credits.crew,
      seasons: ref.kind === 'series' ? readSeasons(response) : [],
      similar: similarPage.items,
      availability: {
        status: media.length > 0 ? 'available' : 'not-licensed',
        message:
          media.length > 0
            ? null
            : 'Metadata is available, but this deployment holds no licence to stream this title. Connect a media source to enable playback.',
        media,
      },
    };
  }

  supportsUpcoming(): boolean {
    return true;
  }
}

function mediaKindsFor(media: MediaFilter): TitleKind[] {
  if (media === 'movie') return ['movie'];
  if (media === 'all') return ['movie', 'series'];
  return ['series'];
}

function matchesMedia(summary: TitleSummary, media: MediaFilter): boolean {
  switch (media) {
    case 'all':
      return true;
    case 'movie':
      return summary.kind === 'movie';
    case 'tv':
      return summary.kind === 'series' && !summary.categories.includes('anime') && !summary.categories.includes('miniseries');
    case 'anime':
      return summary.categories.includes('anime');
    case 'kids':
      return summary.categories.includes('kids');
    case 'documentary':
      return summary.categories.includes('documentary');
    default:
      return true;
  }
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function knownFor(record: Json): string | null {
  const known = record.known_for;
  if (!Array.isArray(known) || known.length === 0) return null;
  const first = known[0] as Json;
  return str(first.title) ?? str(first.name);
}

function readCredits(value: unknown, fallbackPoster: string | null) {
  const record = (value ?? {}) as Json;
  const cast: Credit[] = (Array.isArray(record.cast) ? (record.cast as Json[]) : [])
      .slice(0, 18)
      .map((entry: Json) => {
        const person = entry;
        const id = num(person.id);
        return {
          id: id ? `tmdb:person:${id}` : `tmdb:person:${String(person.id)}`,
          name: str(person.name) ?? 'Unknown',
          role: 'cast',
          character: str(person.character),
          profileUrl: imagePath(person.profile_path, 'w185'),
        };
      });

  const interestingJobs = new Set([
    'Director',
    'Screenplay',
    'Writer',
    'Story',
    'Producer',
    'Executive Producer',
    'Director of Photography',
    'Original Music Composer',
  ]);
  const crew: Credit[] = (Array.isArray(record.crew) ? (record.crew as Json[]) : [])
    .filter((entry: Json) => interestingJobs.has(str(entry.job) ?? ''))
    .slice(0, 12)
    .map((entry: Json) => {
      const person = entry;
      const id = num(person.id);
      return {
        id: id ? `tmdb:person:${id}` : `tmdb:person:${String(person.id)}`,
        name: str(person.name) ?? 'Unknown',
        role: 'crew',
        character: str(person.job),
        profileUrl: imagePath(person.profile_path, 'w185'),
      };
    });

  return { cast, crew, fallbackPoster };
}

function readMovieCertification(response: Json): string | null {
  const results = (response.release_dates as Json)?.results;
  if (!Array.isArray(results)) return null;
  for (const entry of results as Json[]) {
    if (str(entry.iso_3166_1) !== 'US') continue;
    const items = Array.isArray(entry.release_dates) ? (entry.release_dates as Json[]) : [];
    for (const item of items) {
      const certification = str(item.certification);
      if (certification && certification !== 'NR') return certification;
    }
  }
  return null;
}

function readTvCertification(response: Json): string | null {
  const results = (response.content_ratings as Json)?.results;
  if (!Array.isArray(results)) return null;
  for (const entry of results as Json[]) {
    if (str(entry.iso_3166_1) !== 'US') continue;
    const rating = str(entry.rating);
    if (rating) return rating;
  }
  return null;
}

function readSeasons(response: Json): SeasonSummary[] {
  const seasons = Array.isArray(response.seasons) ? (response.seasons as Json[]) : [];
  return seasons
    .filter((season) => (num(season.season_number) ?? 0) > 0)
    .map((season) => ({
      id: `tmdb:season:${String(season.id)}`,
      seasonNumber: num(season.season_number) ?? 0,
      name: str(season.name) ?? `Season ${num(season.season_number) ?? 0}`,
      overview: str(season.overview) ?? '',
      airDate: str(season.air_date),
      posterUrl: imagePath(season.poster_path, 'original'),
      episodeCount: num(season.episode_count) ?? 0,
    }));
}

export async function tmdbEpisodes(seriesId: string, seasonNumber: number): Promise<EpisodeSummary[]> {
  const response = await tmdbFetch<Json>(`/tv/${seriesId}/season/${seasonNumber}`, {}, REVALIDATE);
  const episodes = Array.isArray(response.episodes) ? (response.episodes as Json[]) : [];
  return episodes.map((episode) => ({
    id: `tmdb:episode:${String(episode.id)}`,
    seasonNumber,
    episodeNumber: num(episode.episode_number) ?? 0,
    name: str(episode.name) ?? `Episode ${num(episode.episode_number) ?? 0}`,
    overview: str(episode.overview) ?? '',
    runtimeMinutes: num(episode.runtime),
    airDate: str(episode.air_date),
    stillUrl: imagePath(episode.still_path, 'w780'),
    voteAverage: (() => {
      const score = num(episode.vote_average);
      return score && score > 0 ? score : null;
    })(),
  }));
}

export async function mediaForEpisodeDetails(
  seriesId: string,
  seasonNumber: number,
  episodeNumber: number,
) {
  return mediaForEpisode(makeTitleId('tmdb', 'series', seriesId), seasonNumber, episodeNumber);
}
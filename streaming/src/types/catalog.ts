/**
 * Provider-agnostic catalog domain model.
 *
 * Every field here is either (a) sourced from a real metadata provider or
 * (b) explicitly `null` when the source does not know. Nothing here is invented:
 * popularity, ratings and "trending" are provider values, never local guesses.
 */

/** The two shapes a "title" can take across providers. */
export type TitleKind = 'movie' | 'series';

/** Broad internal buckets used for navigation and kids gating. */
export type ContentCategory =
  | 'movie'
  | 'series'
  | 'anime'
  | 'animation'
  | 'documentary'
  | 'reality'
  | 'miniseries'
  | 'kdrama'
  | 'kids';

export interface TitleSummary {
  /** Stable, globally unique id for this provider record: `<provider>:<kind>:<externalId>`. */
  id: string;
  /** Which metadata provider produced this record (`tmdb`, `dev`). */
  providerId: string;
  /** Provider-native id. */
  externalId: string;
  kind: TitleKind;
  title: string;
  originalTitle: string | null;
  tagline: string | null;
  overview: string;
  year: number | null;
  releaseDate: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  genres: string[];
  /** Minutes for movies, null when unknown or for series (use episode runtime). */
  runtimeMinutes: number | null;
  /** e.g. `PG-13`, `TV-14`. Null when the provider has no value. */
  certification: string | null;
  originalLanguage: string | null;
  /** 0–10 provider score. Null when the provider has not scored the title. */
  voteAverage: number | null;
  voteCount: number | null;
  /** Provider popularity index used for ordering. Null when unavailable. */
  popularity: number | null;
  /** Additional provider labels (Animation, Reality, Documentary, Mini-Series, K-Drama…). */
  categories: ContentCategory[];
  /** Provider-declared adult content flag. */
  adult: boolean;
}

export interface Credit {
  id: string;
  name: string;
  role: string;
  character: string | null;
  profileUrl: string | null;
}

export interface EpisodeSummary {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  overview: string;
  runtimeMinutes: number | null;
  airDate: string | null;
  stillUrl: string | null;
  voteAverage: number | null;
}

export interface SeasonSummary {
  id: string;
  seasonNumber: number;
  name: string;
  overview: string;
  airDate: string | null;
  posterUrl: string | null;
  episodeCount: number;
}

export interface SubtitleTrack {
  /** BCP-47 tag, e.g. `en`, `es`. */
  lang: string;
  label: string;
  url: string;
  kind: 'vtt';
  /** True when the provider marks the track as forced or SDH. */
  default?: boolean;
}

export interface AudioTrack {
  lang: string;
  label: string;
  groupId?: string;
  name?: string;
}

/** One downloadable rendition. Sizes are HEAD-verified at runtime, never guessed. */
export interface Rendition {
  id: string;
  label: string;
  url: string;
  mimeType: string;
  /** Nominal vertical resolution taken from the manifest, used for ordering. */
  height: number;
  /** True when `Content-Length` was confirmed by the server. */
  bytesVerified?: boolean;
  bytes?: number;
}

/** A playable item: a movie, or one episode of a series. */
export interface MediaSource {
  id: string;
  titleId: string;
  kind: TitleKind;
  label: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeName: string | null;
  url: string;
  mimeType: string;
  container: 'hls' | 'dash' | 'mp4' | 'webm';
  durationSeconds: number | null;
  /** Human-readable licence/attribution for the stream itself. */
  license: string;
  licenseUrl: string | null;
  downloadable: boolean;
  renditions: Rendition[];
  subtitles: SubtitleTrack[];
  audioTracks: AudioTrack[];
  /** Credits/intro skip window. Only present when the media manifest declares it. */
  intro: { start: number; end: number } | null;
  /** Optional muted preview clip for the homepage hero. Null unless licensed. */
  preview: {
    url: string;
    mimeType: string;
    license: string;
    licenseUrl: string | null;
  } | null;
  /**
   * The server-side URL for this source, when the deployment routes playback
   * through its own streaming origin. It is the same media, fetched from this
   * server instead of the origin, so byte ranges and caching work and the
   * origin URL never reaches the browser.
   */
  streamUrl?: string | null;
}

export type AvailabilityReason = 'available' | 'not-licensed' | 'coming-soon' | 'unknown';

export interface TitleDetails extends TitleSummary {
  /** Structured availability, so the UI can explain *why* Play/Download is missing. */
  availability: {
    status: AvailabilityReason;
    message: string | null;
    media: MediaSource[];
  };
  status: string | null;
  taglineUrl: string | null;
  homepage: string | null;
  cast: Credit[];
  crew: Credit[];
  seasons: SeasonSummary[];
  similar: TitleSummary[];
}

export interface Page<T> {
  items: T[];
  /** 1-based page index. */
  page: number;
  totalPages: number;
  /** Opaque cursor for the next page; `null` when the source is exhausted. */
  cursor: string | null;
  /** True when more pages exist. */
  hasMore: boolean;
}

export type SortOption = 'popularity' | 'rating' | 'release_date' | 'title' | 'revenue';
export type MediaFilter = 'all' | 'movie' | 'tv' | 'anime' | 'kids' | 'documentary';

/** A curated discovery shelf. Providers map these onto whatever they really support. */
export type CategoryKey =
  | 'movie'
  | 'series'
  | 'anime'
  | 'animation-movie'
  | 'animation-series'
  | 'reality'
  | 'miniseries'
  | 'kdrama'
  | 'international'
  | 'standup'
  | 'documentary'
  | 'kids'
  | 'coming-soon';

export interface DiscoverQuery {
  media: MediaFilter;
  genreId?: number | string;
  /** Comma-separated genre ids (intersection). */
  withGenres?: string;
  year?: number;
  yearGte?: number;
  yearLte?: number;
  language?: string;
  region?: string;
  minRating?: number;
  minVoteCount?: number;
  sort: SortOption;
  page: number;
  /** Curated shelf. Providers ignore it when they cannot honour it. */
  category?: CategoryKey;
}

export interface SearchQuery {
  q: string;
  media: MediaFilter;
  year?: number;
  language?: string;
  minRating?: number;
  page: number;
  category?: CategoryKey;
}

export interface SearchResults {
  query: string;
  titles: Page<TitleSummary>;
  people: Array<{ id: string; name: string; role: string; profileUrl: string | null }>;
  /** True when the provider cannot search people for this query. */
  peopleSupported: boolean;
}

/** A genre as returned by the provider (id + name). */
export interface Genre {
  id: number;
  name: string;
  slug: string;
}
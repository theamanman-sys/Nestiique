import type { ContentCategory, TitleKind } from '@/types/catalog';
import catalog from './catalog.json';

/**
 * Bundled development catalog.
 *
 * The data itself lives in `catalog.json` so that plain Node scripts — the
 * artwork generator and the trailer generator — can read it without a
 * TypeScript toolchain or a bundler. This file is the typed seam between that
 * JSON and the provider.
 *
 * WARNING: this is a hand-maintained sample list used when no metadata provider
 * is configured. It exists so every screen, filter and empty state is
 * exercisable offline. It is NOT an authoritative catalog, it is not exhaustive,
 * and it contains NO popularity scores, ratings or review counts, because
 * inventing those would be dishonest. Those fields are null and the UI renders
 * nothing for them.
 *
 * With TMDB_API_KEY set this entire file is bypassed.
 */

export interface DevEpisode {
  seasonNumber: number;
  episodeNumber: number;
  name: string;
  overview: string;
  runtimeMinutes: number;
  airDate: string;
  /** Path to the generated still, relative to the site root. */
  stillPath: string;
}

export interface DevTitle {
  slug: string;
  kind: TitleKind;
  title: string;
  year: number;
  releaseDate: string;
  runtimeMinutes: number | null;
  language: string;
  genres: string[];
  categories: ContentCategory[];
  overview: string;
  adult?: boolean;
  /** Present when the media manifest grants playback rights. */
  playable?: boolean;
  /** Sample season/episode listing. Series only. */
  episodes?: DevEpisode[];
}

interface CatalogFile {
  version: number;
  note: string;
  titles: Array<Omit<DevTitle, 'kind' | 'categories'> & { kind: string; categories: string[] }>;
}

const file = catalog as CatalogFile;

export const DEV_CATALOG_NOTE = file.note;

export const DEV_TITLES: DevTitle[] = file.titles.map((entry) => ({
  slug: entry.slug,
  kind: entry.kind as TitleKind,
  title: entry.title,
  year: entry.year,
  releaseDate: entry.releaseDate,
  runtimeMinutes: entry.runtimeMinutes,
  language: entry.language,
  genres: entry.genres,
  categories: entry.categories as ContentCategory[],
  overview: entry.overview,
  ...(entry.adult ? { adult: true } : {}),
  ...(entry.episodes ? { episodes: entry.episodes } : {}),
}));

export const DEV_GENRES: string[] = Array.from(
  new Set(DEV_TITLES.flatMap((entry) => entry.genres)),
).sort();

export const DEV_LANGUAGES: Array<{ code: string; name: string }> = [
  { code: 'en', name: 'English' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'es', name: 'Spanish' },
  { code: 'it', name: 'Italian' },
  { code: 'zh', name: 'Chinese' },
];

/** Genre order used by the navigation. */
export const GENRE_ORDER = [
  'Action',
  'Adventure',
  'Comedy',
  'Horror',
  'Thriller',
  'Mystery',
  'Crime',
  'Romance',
  'Drama',
  'Science Fiction',
  'Fantasy',
  'Documentary',
  'Family',
  'Music',
  'War',
  'History',
  'Sports',
] as const;

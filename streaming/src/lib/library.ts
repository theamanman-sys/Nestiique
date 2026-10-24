import type { LibraryTitleSnapshot } from '@/types/app';

/**
 * Library helpers shared by server pages and client components.
 *
 * This module deliberately has no `server-only` marker: client components need
 * the snapshot → summary conversion too, and pulling it from the server layer
 * would drag the database module into the browser bundle.
 */

export interface LibraryEntry {
  snapshot: LibraryTitleSnapshot;
  addedAt: string;
}

/** Library snapshots are rendered with the same card component as the catalog. */
export function snapshotToSummary(snapshot: LibraryTitleSnapshot) {
  const [providerId = 'dev', , externalId = snapshot.id] = snapshot.id.split(':');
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
    categories: snapshot.categories as never,
    adult: false,
  };
}

export function toSnapshotEntry(row: {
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
  addedAt: string;
}): LibraryEntry {
  return {
    addedAt: row.addedAt,
    snapshot: {
      id: row.id,
      title: row.title,
      kind: row.kind,
      posterUrl: row.posterUrl,
      backdropUrl: row.backdropUrl,
      year: row.year,
      releaseDate: row.releaseDate,
      genres: row.genres,
      runtimeMinutes: row.runtimeMinutes,
      certification: row.certification,
      categories: row.categories,
      overview: row.overview,
    },
  };
}
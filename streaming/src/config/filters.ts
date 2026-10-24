/** Filter option data shared by server pages and the client filter panel. */

import type { Genre, MediaFilter, SortOption } from '@/types/catalog';

/** Years offered by the release-year filter, newest first. */
export function yearRange(count = 40): number[] {
  const now = new Date().getFullYear() + 2;
  return Array.from({ length: count }, (_, index) => now - index);
}

export const REGION_OPTIONS: Array<{ code: string; name: string }> = [
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'South Korea' },
  { code: 'FR', name: 'France' },
  { code: 'DE', name: 'Germany' },
  { code: 'ES', name: 'Spain' },
  { code: 'IT', name: 'Italy' },
  { code: 'IN', name: 'India' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'BR', name: 'Brazil' },
  { code: 'AU', name: 'Australia' },
  { code: 'CA', name: 'Canada' },
  { code: 'CN', name: 'China' },
];

export const MEDIA_OPTIONS: Array<{ value: MediaFilter; label: string }> = [
  { value: 'all', label: 'Everything' },
  { value: 'movie', label: 'Movies' },
  { value: 'tv', label: 'TV shows' },
  { value: 'anime', label: 'Anime' },
  { value: 'documentary', label: 'Documentaries' },
  { value: 'kids', label: 'Kids & family' },
];

export const SORT_OPTIONS: Array<{ value: SortOption; label: string }> = [
  { value: 'popularity', label: 'Most popular' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'release_date', label: 'Newest first' },
  { value: 'title', label: 'Title A–Z' },
];

export interface FilterDefinition {
  genres: Genre[];
  languages: Array<{ code: string; name: string }>;
  years: number[];
  regions: Array<{ code: string; name: string }>;
}
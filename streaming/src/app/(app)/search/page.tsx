import type { Metadata } from 'next';
import { SearchExperience } from '@/components/search/search-experience';
import { searchCatalog } from '@/server/catalog';
import type { RawSearchParams } from '@/server/browse';
import { first } from '@/server/browse';
import type { SearchResults } from '@/types/catalog';
import type { MediaFilter } from '@/types/catalog';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  const q = first((await searchParams).q);
  return { title: q ? `Search: ${q}` : 'Search' };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const q = first(params.q).trim();
  const mediaRaw = first(params.media);
  const media = (
    ['all', 'movie', 'tv', 'anime', 'kids', 'documentary'].includes(mediaRaw) ? mediaRaw : 'all'
  ) as MediaFilter;
  const yearRaw = Number.parseInt(first(params.year), 10);
  const ratingRaw = Number.parseFloat(first(params.minRating));

  let results: SearchResults | null = null;
  if (q.length >= 2) {
    results = await searchCatalog({
      q,
      media,
      page: 1,
      ...(Number.isFinite(yearRaw) && yearRaw > 1870 ? { year: yearRaw } : {}),
      ...(Number.isFinite(ratingRaw) && ratingRaw > 0 ? { minRating: ratingRaw } : {}),
    });
  }

  return <SearchExperience initialQuery={q} initialResults={results} />;
}
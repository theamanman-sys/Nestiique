import type { Metadata } from 'next';
import { CatalogPage } from '@/components/catalog/catalog-page';
import { REGION_OPTIONS, yearRange } from '@/config/filters';
import { loadCatalogPage, parseFilters, type RawSearchParams } from '@/server/browse';

export const metadata: Metadata = { title: 'Movies' };
export const dynamic = 'force-dynamic';

export default async function MoviesPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const filters = parseFilters({ ...(await searchParams), media: 'movie' });
  const data = await loadCatalogPage(filters);

  return (
    <CatalogPage
      title="Movies"
      eyebrow="Feature films"
      description="Every feature film the connected catalog returns, with the genre, year, language and rating filters that actually shape the query."
      filters={filters}
      lockedMedia="movie"
      definition={{
        genres: data.genres,
        languages: data.languages,
        years: yearRange(),
        regions: REGION_OPTIONS,
      }}
      initialPage={data.page}
      restoreKey={`movies:${JSON.stringify(filters)}`}
      providerNote={
        data.isLiveProvider
          ? undefined
          : 'Runtime, release date and overview come from the development dataset. Ratings are not available there, so none are displayed.'
      }
    />
  );
}
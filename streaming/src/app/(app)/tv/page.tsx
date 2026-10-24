import type { Metadata } from 'next';
import { CatalogPage } from '@/components/catalog/catalog-page';
import { REGION_OPTIONS, yearRange } from '@/config/filters';
import { loadCatalogPage, parseFilters, type RawSearchParams } from '@/server/browse';

export const metadata: Metadata = { title: 'TV Shows' };
export const dynamic = 'force-dynamic';

export default async function TvPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const filters = parseFilters({ ...(await searchParams), media: 'tv' });
  const data = await loadCatalogPage(filters);

  return (
    <CatalogPage
      title="TV shows"
      eyebrow="Series"
      description="Series with seasons and episodes. Open any title to browse its season list when the provider publishes one."
      filters={filters}
      lockedMedia="tv"
      definition={{
        genres: data.genres,
        languages: data.languages,
        years: yearRange(),
        regions: REGION_OPTIONS,
      }}
      initialPage={data.page}
      restoreKey={`tv:${JSON.stringify(filters)}`}
      providerNote={
        data.isLiveProvider
          ? undefined
          : 'Season and episode data requires a live metadata provider; the development dataset describes series without episode lists.'
      }
    />
  );
}
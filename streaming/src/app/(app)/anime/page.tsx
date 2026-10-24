import type { Metadata } from 'next';
import { CatalogPage } from '@/components/catalog/catalog-page';
import { REGION_OPTIONS, yearRange } from '@/config/filters';
import { loadCatalogPage, parseFilters, type RawSearchParams } from '@/server/browse';

export const metadata: Metadata = { title: 'Anime' };
export const dynamic = 'force-dynamic';

export default async function AnimePage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const filters = parseFilters({ ...(await searchParams), media: 'anime', category: 'anime' });
  const data = await loadCatalogPage(filters);

  return (
    <CatalogPage
      title="Anime"
      eyebrow="Japanese animation"
      description="Japanese animation from the provider's anime shelf, with films and series side by side."
      filters={filters}
      lockedMedia="anime"
      definition={{
        genres: data.genres,
        languages: data.languages,
        years: yearRange(),
        regions: REGION_OPTIONS,
      }}
      initialPage={data.page}
      restoreKey={`anime:${JSON.stringify(filters)}`}
    />
  );
}
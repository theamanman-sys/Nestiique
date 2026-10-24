import type { Metadata } from 'next';
import { CatalogPage } from '@/components/catalog/catalog-page';
import { REGION_OPTIONS, yearRange } from '@/config/filters';
import { loadCatalogPage, parseFilters, type RawSearchParams } from '@/server/browse';

export const metadata: Metadata = { title: 'Kids & family' };
export const dynamic = 'force-dynamic';

export default async function KidsPage({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const filters = parseFilters({ ...(await searchParams), media: 'kids', category: 'kids' });
  const data = await loadCatalogPage(filters);

  return (
    <CatalogPage
      title="Kids & family"
      eyebrow="Age appropriate"
      description="Family-tagged titles only. Kids profiles are restricted to this shelf everywhere else in the app."
      filters={filters}
      lockedMedia="kids"
      definition={{
        genres: data.genres,
        languages: data.languages,
        years: yearRange(),
        regions: REGION_OPTIONS,
      }}
      initialPage={data.page}
      restoreKey={`kids:${JSON.stringify(filters)}`}
      providerNote="Filtering is by the provider's own family tagging. Where a certification is available it is shown on the title page."
    />
  );
}
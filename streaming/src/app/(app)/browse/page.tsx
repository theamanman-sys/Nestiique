import type { Metadata } from 'next';
import { CatalogPage } from '@/components/catalog/catalog-page';
import { REGION_OPTIONS, yearRange } from '@/config/filters';
import { loadCatalogPage, parseFilters, type RawSearchParams } from '@/server/browse';
import { getActiveViewer } from '@/server/auth';

export const metadata: Metadata = { title: 'Browse' };
export const dynamic = 'force-dynamic';

export default async function BrowsePage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const viewer = await getActiveViewer();
  const isKids = viewer?.profile?.kind === 'kids';
  const filters = parseFilters(await searchParams);
  const data = await loadCatalogPage(filters, { isKids: Boolean(isKids) });

  return (
    <CatalogPage
      title="Browse everything"
      eyebrow="Catalog"
      description={
        isKids
          ? 'Your kids profile only reaches family-tagged titles. Every filter below is applied to the real query, not just the look of the page.'
          : 'Filter the whole connected catalog by type, genre, year, language, region and rating. Results come straight from the provider, page by page.'
      }
      filters={filters}
      definition={{
        genres: data.genres,
        languages: data.languages,
        years: yearRange(),
        regions: REGION_OPTIONS,
      }}
      initialPage={data.page}
      restoreKey={`browse:${JSON.stringify(filters)}`}
      providerNote={
        data.isLiveProvider
          ? 'Catalog source: TMDB (metadata and artwork only). Playback requires a licensed media source.'
          : 'Catalog source: bundled development dataset. No ratings or popularity figures exist here, so none are shown.'
      }
    />
  );
}
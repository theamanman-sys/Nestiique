import type { Metadata } from 'next';
import Link from 'next/link';
import { CatalogPage } from '@/components/catalog/catalog-page';
import { REGION_OPTIONS, yearRange } from '@/config/filters';
import { loadCatalogPage, parseFilters, type RawSearchParams } from '@/server/browse';
import { getActiveViewer } from '@/server/auth';
import { GENRE_ORDER } from '@/server/catalog/dev/dataset';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const name = slug.replace(/-/g, ' ');
  return { title: name.replace(/\b\w/g, (c) => c.toUpperCase()) };
}

export default async function GenrePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const { slug } = await params;
  const viewer = await getActiveViewer();
  const isKids = viewer?.profile?.kind === 'kids';
  const filters = parseFilters({ ...(await searchParams), genre: slug });
  const data = await loadCatalogPage(filters, { isKids: Boolean(isKids) });
  const label =
    GENRE_ORDER.find((genre) => genre.toLowerCase().replace(/\s+/g, '-') === slug) ??
    slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const related = GENRE_ORDER.filter(
    (genre) => genre.toLowerCase().replace(/\s+/g, '-') !== slug,
  )
    .slice(0, 14)
    .map((genre) => ({
      label: genre,
      href: `/genre/${genre.toLowerCase().replace(/\s+/g, '-')}`,
    }));

  return (
    <CatalogPage
      title={label}
      eyebrow="Genre"
      description={`Everything the catalog currently holds under ${label}. Keep scrolling — each page is fetched on demand.`}
      filters={filters}
      definition={{
        genres: data.genres,
        languages: data.languages,
        years: yearRange(),
        regions: REGION_OPTIONS,
      }}
      initialPage={data.page}
      restoreKey={`genre:${slug}:${JSON.stringify(filters)}`}
    >
      <section aria-label="Other genres">
        <h2 className="mb-3 text-[15px] font-bold tracking-tight">Other genres</h2>
        <div className="flex flex-wrap gap-2">
          {related.map((genre) => (
            <Link
              key={genre.href}
              href={genre.href}
              className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] text-muted transition-colors hover:border-line-strong hover:text-fg"
            >
              {genre.label}
            </Link>
          ))}
        </div>
      </section>
    </CatalogPage>
  );
}
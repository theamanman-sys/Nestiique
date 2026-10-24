import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CatalogPage } from '@/components/catalog/catalog-page';
import { REGION_OPTIONS, yearRange } from '@/config/filters';
import { loadCatalogPage, parseFilters, type RawSearchParams } from '@/server/browse';
import { getActiveViewer } from '@/server/auth';
import { CATEGORY_PAGES } from '@/config/shelves';
import type { CategoryKey } from '@/types/catalog';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ key: string }>;
}): Promise<Metadata> {
  const { key } = await params;
  const match = CATEGORY_PAGES.find((page) => page.key === key);
  return { title: match?.title ?? 'Category' };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const { key } = await params;
  const definition = CATEGORY_PAGES.find((page) => page.key === key);
  if (!definition) notFound();

  const viewer = await getActiveViewer();
  const isKids = viewer?.profile?.kind === 'kids';
  const filters = parseFilters({ ...(await searchParams), category: key as CategoryKey });
  const data = await loadCatalogPage(filters, { isKids: Boolean(isKids) });

  return (
    <CatalogPage
      title={definition.title}
      eyebrow="Category"
      description={definition.description}
      filters={filters}
      definition={{
        genres: data.genres,
        languages: data.languages,
        years: yearRange(),
        regions: REGION_OPTIONS,
      }}
      initialPage={data.page}
      restoreKey={`category:${key}:${JSON.stringify(filters)}`}
    >
      <section aria-label="Other categories">
        <h2 className="mb-3 text-[15px] font-bold tracking-tight">Other categories</h2>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_PAGES.filter((page) => page.key !== key).map((page) => (
            <Link
              key={page.key}
              href={page.href}
              className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] text-muted transition-colors hover:border-line-strong hover:text-fg"
            >
              {page.title}
            </Link>
          ))}
        </div>
      </section>
    </CatalogPage>
  );
}
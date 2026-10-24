import { getTrending } from '@/server/catalog';
import { CatalogRow } from '@/components/catalog/catalog-row';

export const dynamic = 'force-dynamic';

export default async function NewPopularPage() {
  const trending = await getTrending({ media: 'all', window: 'week', page: 1 });
  return (
    <div className="px-[var(--pad-x)] py-8">
      <h1 className="mb-6 text-3xl font-bold">New & Popular</h1>
      <CatalogRow title="Trending Now" items={trending.items} ranked size="large" />
    </div>
  );
}

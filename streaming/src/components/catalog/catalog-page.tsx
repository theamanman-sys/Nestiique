import { cn } from '@/lib/cn';
import { FilterPanel } from './filter-panel';
import { InfiniteTitleGrid } from './infinite-grid';
import type { FilterDefinition } from '@/config/filters';
import type { CategoryKey, MediaFilter, Page, TitleSummary } from '@/types/catalog';

export interface CatalogPageProps {
  title: string;
  description: string;
  eyebrow?: string;
  filters: {
    media: MediaFilter;
    genre?: string;
    sort: string;
    category?: CategoryKey;
    year?: number;
    language?: string;
    region?: string;
    minRating?: number;
    page: number;
  };
  definition: FilterDefinition;
  initialPage: Page<TitleSummary & { playable: boolean }>;
  lockedMedia?: MediaFilter;
  restoreKey: string;
  providerNote?: string;
  children?: React.ReactNode;
}

/**
 * Shared layout for Browse, genre pages, category pages and the top-level
 * Movies / TV / Anime / Kids pages. One implementation, one set of states.
 */
export function CatalogPage({
  title,
  description,
  eyebrow,
  filters,
  definition,
  initialPage,
  lockedMedia,
  restoreKey,
  providerNote,
  children,
}: CatalogPageProps) {
  const params: Record<string, string | number | undefined> = {
    media: lockedMedia ?? filters.media,
    genre: filters.genre,
    year: filters.year,
    language: filters.language,
    region: filters.region,
    minRating: filters.minRating,
    sort: filters.sort === 'popularity' ? undefined : filters.sort,
    category: filters.category,
  };

  return (
    <div className="px-[var(--pad-x)] pb-16 pt-6">
      <header className="mb-6">
        {eyebrow ? (
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.24em] text-accent">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-[26px] font-bold tracking-tight md:text-[32px]">{title}</h1>
        <p className="mt-2 max-w-2xl text-pretty text-[13.5px] leading-relaxed text-muted">
          {description}
        </p>
        {providerNote ? (
          <p className="mt-2 max-w-2xl text-[11.5px] leading-relaxed text-faint">{providerNote}</p>
        ) : null}
      </header>

      <FilterPanel definition={definition} lockedMedia={lockedMedia} />

      <p className="mb-4 text-[12.5px] text-muted">
        Showing <span className="font-semibold text-fg">{initialPage.items.length}</span> of page{' '}
        {initialPage.page} · {initialPage.totalPages.toLocaleString()} pages available
      </p>

      <InfiniteTitleGrid
        initialPage={initialPage}
        endpoint="/api/catalog/discover"
        params={params}
        restoreKey={restoreKey}
      />

      {children ? <div className={cn('mt-12')}>{children}</div> : null}
    </div>
  );
}
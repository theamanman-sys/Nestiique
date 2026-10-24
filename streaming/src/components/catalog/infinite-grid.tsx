'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import type { Page, TitleSummary } from '@/types/catalog';
import { TitleCard, type CardSize } from './title-card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import { Button, Spinner } from '@/components/ui/button';
import { IconFilter, IconRetry } from '@/components/ui/icon';

export interface GridItem extends TitleSummary {
  playable?: boolean;
}

const PAGE_SIZE = 24;
const SCROLL_KEY = 'cinexa:grid-scroll';

/**
 * Incremental poster grid.
 *
 * Pages are appended as the sentinel approaches the viewport; a visible
 * "Load more" button does the same thing for anyone not using a pointer.
 * Requests are single-flight and results are de-duplicated by title id, so
 * repeated scrolls can never double-append or fire twice.
 */
export function InfiniteTitleGrid({
  initialPage,
  endpoint,
  params,
  size = 'medium',
  restoreKey,
  emptyTitle = 'Nothing here yet',
  emptyDescription = 'No titles matched these filters in the connected catalog.',
}: {
  initialPage: Page<TitleSummary> & { items: GridItem[] };
  endpoint: string;
  params: Record<string, string | number | undefined>;
  size?: CardSize;
  /** Stable key used to restore scroll position when navigating back. */
  restoreKey: string;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const [items, setItems] = useState<GridItem[]>(initialPage.items);
  const [page, setPage] = useState(initialPage.page);
  const [hasMore, setHasMore] = useState(initialPage.hasMore);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEnd, setShowEnd] = useState(false);

  const sentinel = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  const scrollRestored = useRef(false);

  const queryString = useMemo(() => {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === '' || value === 'all') continue;
      search.set(key, String(value));
    }
    return search.toString();
  }, [params]);

  const loadMore = useCallback(
    async (nextPage: number, signal?: AbortSignal) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setLoading(true);
      setError(null);
      try {
        const search = new URLSearchParams(queryString);
        search.set('page', String(nextPage));
        const response = await fetch(`${endpoint}?${search.toString()}`, { signal });
        if (!response.ok) throw new Error(`Request failed (${response.status})`);
        const body = (await response.json()) as Page<GridItem>;

        setItems((current) => {
          const seen = new Set(current.map((item) => item.id));
          const fresh = body.items.filter((item) => !seen.has(item.id));
          return [...current, ...fresh];
        });
        setPage(body.page);
        setHasMore(body.hasMore);
        setShowEnd(!body.hasMore && body.items.length > 0);
      } catch (caught) {
        if ((caught as Error).name === 'AbortError') return;
        setError(
          caught instanceof Error
            ? caught.message
            : 'The next page could not be loaded.',
        );
      } finally {
        inFlight.current = false;
        setLoading(false);
      }
    },
    [endpoint, queryString],
  );

  // IntersectionObserver drives the automatic load.
  useEffect(() => {
    const element = sentinel.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && hasMore && !inFlight.current && !error) {
          void loadMore(page + 1);
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, page, loadMore, error]);

  // Restore the previous scroll position when coming back from a title page.
  useLayoutEffect(() => {
    if (scrollRestored.current) return;
    scrollRestored.current = true;
    const stored = window.sessionStorage.getItem(SCROLL_KEY);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as { key: string; y: number };
      if (parsed.key !== restoreKey) return;
      // Let the first render settle before jumping.
      requestAnimationFrame(() => window.scrollTo({ top: parsed.y, behavior: 'auto' }));
    } catch {
      /* ignore malformed state */
    }
  }, [restoreKey]);

  useEffect(() => {
    const save = () => {
      window.sessionStorage.setItem(
        SCROLL_KEY,
        JSON.stringify({ key: restoreKey, y: window.scrollY }),
      );
    };
    window.addEventListener('pagehide', save);
    return () => {
      save();
      window.removeEventListener('pagehide', save);
    };
  }, [restoreKey]);

  if (items.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} icon={<IconFilter size={22} />} />;
  }

  return (
    <div>
      <ul
        className="grid grid-cols-3 gap-x-3.5 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8"
        style={{ contentVisibility: 'auto' }}
      >
        {items.map((item) => (
          <li key={item.id} style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 320px' }}>
            <TitleCard title={item} size={size} playable={item.playable} />
          </li>
        ))}
        {loading
          ? Array.from({ length: PAGE_SIZE / 2 }).map((_, index) => (
              <li key={`skeleton-${index}`}>
                <Skeleton className="aspect-[2/3] w-full rounded-[10px]" />
              </li>
            ))
          : null}
      </ul>

      <div ref={sentinel} aria-hidden="true" className="h-px" />

      <div className="mt-8 flex flex-col items-center gap-3">
        {error ? (
          <ErrorState
            title="Could not load more titles"
            description={error}
            onRetry={() => void loadMore(page + 1)}
          />
        ) : null}

        {hasMore ? (
          <Button
            variant="secondary"
            onClick={() => void loadMore(page + 1)}
            loading={loading}
            className="min-w-40"
          >
            {loading ? 'Loading' : 'Load more'}
          </Button>
        ) : showEnd ? (
          <p className="flex items-center gap-2 text-[12.5px] text-faint">
            <IconRetry size={14} />
            That is everything the provider returned — {items.length} titles.
          </p>
        ) : null}

        {loading && hasMore ? (
          <span className="flex items-center gap-2 text-[12px] text-faint">
            <Spinner size={13} /> Loading the next page…
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function GridHeader({
  count,
  label,
  children,
}: {
  count: number;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <p className={cn('text-[13px] text-muted')}>
        <span className="font-semibold text-fg">{count.toLocaleString()}</span> {label}
      </p>
      {children}
    </div>
  );
}
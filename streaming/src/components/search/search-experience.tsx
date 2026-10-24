'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatRelativeTime } from '@/lib/format';
import type { Page, SearchResults, TitleSummary } from '@/types/catalog';
import { MEDIA_OPTIONS, yearRange } from '@/config/filters';
import { TitleCard } from '@/components/catalog/title-card';
import { Button, Spinner } from '@/components/ui/button';
import { Select } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/states';
import {
  IconClose,
  IconFilm,
  IconSearch,
  IconTv,
  IconUser,
} from '@/components/ui/icon';
import { SearchField } from '@/components/search/search-field';
import { useSettings } from '@/components/providers/settings-provider';

interface RecentEntry {
  q: string;
  at: number;
}

export function SearchExperience({ initialQuery, initialResults }: { initialQuery: string; initialResults: SearchResults | null }) {
  const router = useRouter();
  const { settings } = useSettings();
  const [media, setMedia] = useState<'all' | 'movie' | 'tv' | 'anime' | 'kids' | 'documentary'>('all');
  const [year, setYear] = useState('');
  const [minRating, setMinRating] = useState('');
  const [results, setResults] = useState<SearchResults | null>(initialResults);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recents, setRecents] = useState<RecentEntry[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const query = initialQuery.trim();

  const buildUrl = useCallback(
    (nextMedia: string, nextPage: number) => {
      const params = new URLSearchParams();
      if (query) params.set('q', query);
      if (nextMedia !== 'all') params.set('media', nextMedia);
      if (year) params.set('year', year);
      if (minRating) params.set('minRating', minRating);
      if (nextPage > 1) params.set('page', String(nextPage));
      return `/search?${params.toString()}`;
    },
    [query, year, minRating],
  );

  const loadRecents = useCallback(async () => {
    try {
      const response = await fetch('/api/search/recents', { cache: 'no-store' });
      if (!response.ok) return;
      const body = (await response.json()) as { recents: RecentEntry[] };
      setRecents(body.recents ?? []);
    } catch {
      /* recents are optional */
    }
  }, []);

  const runSearch = useCallback(
    async (nextPage: number, replace: boolean) => {
      if (query.length < 2) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);

      const params = new URLSearchParams({ q: query, media, page: String(nextPage) });
      if (year) params.set('year', year);
      if (minRating) params.set('minRating', minRating);

      try {
        const response = await fetch(`/api/catalog/search?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`Search failed (${response.status})`);
        const body = (await response.json()) as SearchResults;
        setResults(body);
        if (settings.privacy.saveSearchHistory) {
          // Record the query, then refresh the recents list from the cookie
          // the server just set.
          await fetch('/api/search/recents', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ q: query }),
          });
          await loadRecents();
        }
        if (replace) router.replace(buildUrl(media, nextPage), { scroll: false });
      } catch (caught) {
        if ((caught as Error).name === 'AbortError') return;
        setError(caught instanceof Error ? caught.message : 'Search failed.');
      } finally {
        setLoading(false);
      }
    },
    [
      query,
      media,
      year,
      minRating,
      router,
      buildUrl,
      settings.privacy.saveSearchHistory,
      loadRecents,
    ],
  );

  useEffect(() => {
    void loadRecents();
  }, [loadRecents]);

  useEffect(() => {
    setResults(initialResults);
  }, [initialResults]);

  // Filter changes re-query the provider.
  useEffect(() => {
    if (query.length < 2) return;
    if (media === 'all' && !year && !minRating) return;
    void runSearch(1, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media, year, minRating]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const titles: Page<TitleSummary> | undefined = results?.titles;
  const people = results?.people ?? [];

  return (
    <div className="px-[var(--pad-x)] pb-16 pt-6">
      <header className="mb-6">
        <h1 className="text-[26px] font-bold tracking-tight md:text-[32px]">Search</h1>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted">
          Queries the connected catalog by title, synopsis, genre and language — plus people when the
          provider indexes them.
        </p>
      </header>

      <SearchField autoFocus={!query} placeholder="Search titles, people, genres…" />

      {query.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-ground/60 p-1">
            {MEDIA_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setMedia(option.value)}
                aria-pressed={media === option.value}
                className={cn(
                  'rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                  media === option.value ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-white/6 hover:text-fg',
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <Select value={year} onChange={(event) => setYear(event.target.value)} className="w-auto min-w-32">
            <option value="">Any year</option>
            {yearRange(30).map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          <Select
            value={minRating}
            onChange={(event) => setMinRating(event.target.value)}
            className="w-auto min-w-32"
          >
            <option value="">Any rating</option>
            <option value="6">6.0+</option>
            <option value="7">7.0+</option>
            <option value="8">8.0+</option>
          </Select>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push('/search')}
          >
            <IconClose size={14} />
            Clear
          </Button>
        </div>
      ) : null}

      {!query ? (
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <section>
            <h2 className="mb-3 text-[14px] font-semibold tracking-tight">Recent searches</h2>
            {recents.length === 0 ? (
              <p className="text-[13px] text-muted">
                Nothing yet. Your recent searches are stored in this browser and never sent anywhere
                else.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {recents.map((entry) => (
                  <li key={entry.q}>
                    <Link
                      href={`/search?q=${encodeURIComponent(entry.q)}`}
                      className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-[13px] text-muted transition-colors hover:bg-white/6 hover:text-fg"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <IconSearch size={14} className="shrink-0 text-faint" />
                        <span className="truncate">{entry.q}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-faint">{formatRelativeTime(entry.at)}</span>
                    </Link>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch('/api/search/recents', { method: 'DELETE' });
                      await loadRecents();
                    }}
                    className="px-3 pt-1 text-[12px] text-faint transition-colors hover:text-danger"
                  >
                    Clear search history
                  </button>
                </li>
              </ul>
            )}
          </section>
          <section>
            <h2 className="mb-3 text-[14px] font-semibold tracking-tight">Try these</h2>
            <div className="flex flex-wrap gap-2">
              {['Action', 'Comedy', 'Anime', 'Documentary', 'K-drama', 'Animation'].map((term) => (
                <Link
                  key={term}
                  href={`/search?q=${encodeURIComponent(term)}`}
                  className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] text-muted transition-colors hover:border-line-strong hover:text-fg"
                >
                  {term}
                </Link>
              ))}
            </div>
            <p className="mt-4 text-[12px] leading-relaxed text-faint">
              Press <kbd className="rounded bg-elevated px-1.5 py-0.5 text-[11px]">/</kbd> anywhere to
              focus the search box, <kbd className="rounded bg-elevated px-1.5 py-0.5 text-[11px]">↑</kbd>{' '}
              <kbd className="rounded bg-elevated px-1.5 py-0.5 text-[11px]">↓</kbd> to move through
              suggestions and <kbd className="rounded bg-elevated px-1.5 py-0.5 text-[11px]">Enter</kbd>{' '}
              to open.
            </p>
          </section>
        </div>
      ) : null}

      {query.length === 1 ? (
        <EmptyState
          icon={<IconSearch size={22} />}
          title="Keep typing"
          description="Enter at least two characters to run a search."
        />
      ) : null}

      {error ? (
        <ErrorState
          title="Search failed"
          description={error}
          onRetry={() => void runSearch(1, true)}
          className="mt-8"
        />
      ) : null}

      {loading && !results ? (
        <ul className="mt-8 grid grid-cols-3 gap-x-3.5 gap-y-6 sm:grid-cols-4 md:grid-cols-6">
          {Array.from({ length: 12 }).map((_, index) => (
            <li key={index}>
              <Skeleton className="aspect-[2/3] w-full rounded-[10px]" />
            </li>
          ))}
        </ul>
      ) : null}

      {results && !error ? (
        <div className="mt-8">
          <p className="mb-4 text-[13px] text-muted">
            {titles?.items.length ?? 0} result{(titles?.items.length ?? 0) === 1 ? '' : 's'} for{' '}
            <span className="font-semibold text-fg">“{query}”</span>
            {results.peopleSupported ? ` · ${people.length} people` : ''}
          </p>

          {people.length > 0 ? (
            <section className="mb-8">
              <h2 className="mb-3 text-[14px] font-semibold tracking-tight">People</h2>
              <ul className="flex flex-wrap gap-2">
                {people.map((person) => (
                  <li key={person.id}>
                    <span className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-[12.5px]">
                      <IconUser size={14} className="text-faint" />
                      <span className="font-medium">{person.name}</span>
                      <span className="text-faint">{person.role}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {(titles?.items.length ?? 0) === 0 ? (
            <EmptyState
              icon={media === 'movie' ? <IconFilm size={22} /> : <IconTv size={22} />}
              title="No matches"
              description={`The catalog returned nothing for “${query}” with these filters. Try a different term or clear the filters.`}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setMedia('all');
                    setYear('');
                    setMinRating('');
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <>
              <ul className="grid grid-cols-3 gap-x-3.5 gap-y-6 sm:grid-cols-4 md:grid-cols-6">
                {titles?.items.map((title) => (
                  <li key={title.id}>
                    <TitleCard title={title} />
                  </li>
                ))}
              </ul>

              {titles?.hasMore ? (
                <div className="mt-8 flex justify-center">
                  <Button
                    variant="secondary"
                    loading={loading}
                    onClick={() => void runSearch((titles?.page ?? 1) + 1, false)}
                  >
                    {loading ? 'Searching…' : 'Load more results'}
                  </Button>
                </div>
              ) : (
                <p className="mt-8 text-center text-[12.5px] text-faint">
                  End of results for “{query}”. Search ordering comes from the provider&apos;s own
                  relevance ranking.
                </p>
              )}
            </>
          )}
        </div>
      ) : null}

      {loading && results ? (
        <p className="mt-6 flex items-center justify-center gap-2 text-[12.5px] text-faint">
          <Spinner size={13} /> Searching…
        </p>
      ) : null}
    </div>
  );
}
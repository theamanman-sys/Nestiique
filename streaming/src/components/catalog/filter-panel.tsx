'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useTransition } from 'react';
import { cn } from '@/lib/cn';
import type { MediaFilter } from '@/types/catalog';
import {
  MEDIA_OPTIONS,
  SORT_OPTIONS,
  type FilterDefinition,
} from '@/config/filters';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/controls';
import { Popover } from '@/components/ui/popover';
import { IconChevronDown, IconFilter } from '@/components/ui/icon';

/**
 * Browse filters.
 *
 * State lives in the URL, so every filter combination is shareable, survives a
 * reload and makes the back button behave. Filters change the request that is
 * made — they are never cosmetic.
 */
export function FilterPanel({
  definition,
  lockedMedia,
  children,
}: {
  definition: FilterDefinition;
  /** Category pages fix the media type (e.g. Anime); the control is hidden. */
  lockedMedia?: MediaFilter;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const get = useCallback((key: string) => params.get(key) ?? '', [params]);

  const setParam = useCallback(
    (key: string, value: string | undefined) => {
      const next = new URLSearchParams(params.toString());
      if (!value || value === 'all') next.delete(key);
      else next.set(key, value);
      next.delete('page');
      startTransition(() => {
        router.replace(`${pathname}?${next.toString()}`, { scroll: false });
      });
    },
    [params, pathname, router],
  );

  const clearAll = useCallback(() => {
    const keep = new URLSearchParams();
    const locked = lockedMedia ?? 'all';
    if (locked !== 'all') keep.set('media', locked);
    startTransition(() => {
      router.replace(`${pathname}${keep.toString() ? `?${keep.toString()}` : ''}`, {
        scroll: false,
      });
    });
  }, [lockedMedia, pathname, router]);

  const activeCount = useMemo(() => {
    const alwaysIgnored = new Set(['q', 'page']);
    const ignored = new Set([...alwaysIgnored]);
    if (lockedMedia) ignored.add('media');
    let count = 0;
    for (const key of ['media', 'genre', 'year', 'language', 'region', 'minRating', 'sort']) {
      if (ignored.has(key)) continue;
      if (get(key)) count += 1;
    }
    return count;
  }, [get, lockedMedia]);

  return (
    <div className="mb-6 flex flex-wrap items-center gap-2">
      {!lockedMedia ? (
        <div className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-ground/60 p-1">
          {MEDIA_OPTIONS.map((option) => {
            const active = (get('media') || 'all') === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setParam('media', option.value)}
                aria-pressed={active}
                className={cn(
                  'rounded-md px-3 py-1.5 text-[12.5px] font-medium transition-colors',
                  active ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-white/6 hover:text-fg',
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ) : null}

      <Popover
        label="Filters"
        width={330}
        align="start"
        trigger={({ toggle, open, ref }) => (
          <button
            ref={ref}
            type="button"
            onClick={toggle}
            aria-expanded={open}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] font-medium transition-colors',
              open || activeCount > 0
                ? 'border-accent/50 bg-accent/10 text-fg'
                : 'border-line text-muted hover:text-fg',
            )}
          >
            <IconFilter size={15} />
            Filters
            {activeCount > 0 ? (
              <span className="rounded-full bg-accent px-1.5 text-[10.5px] font-bold text-accent-ink">
                {activeCount}
              </span>
            ) : null}
            <IconChevronDown size={13} />
          </button>
        )}
      >
        {(close) => (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto p-4">
            <div className="space-y-1.5">
              <label htmlFor="filter-genre" className="text-[12.5px] font-medium">
                Genre
              </label>
              <Select
                id="filter-genre"
                value={get('genre')}
                onChange={(event) => setParam('genre', event.target.value)}
              >
                <option value="">Any genre</option>
                {definition.genres.map((genre) => (
                  <option key={genre.id} value={genre.slug}>
                    {genre.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-year" className="text-[12.5px] font-medium">
                Release year
              </label>
              <Select
                id="filter-year"
                value={get('year')}
                onChange={(event) => setParam('year', event.target.value)}
              >
                <option value="">Any year</option>
                {definition.years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label htmlFor="filter-language" className="text-[12.5px] font-medium">
                  Language
                </label>
                <Select
                  id="filter-language"
                  value={get('language')}
                  onChange={(event) => setParam('language', event.target.value)}
                >
                  <option value="">Any language</option>
                  {definition.languages.map((language) => (
                    <option key={language.code} value={language.code}>
                      {language.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="filter-region" className="text-[12.5px] font-medium">
                  Region
                </label>
                <Select
                  id="filter-region"
                  value={get('region')}
                  onChange={(event) => setParam('region', event.target.value)}
                >
                  <option value="">Any region</option>
                  {definition.regions.map((region) => (
                    <option key={region.code} value={region.code}>
                      {region.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-rating" className="text-[12.5px] font-medium">
                Minimum rating
              </label>
              <Select
                id="filter-rating"
                value={get('minRating')}
                onChange={(event) => setParam('minRating', event.target.value)}
              >
                <option value="">Any rating</option>
                <option value="6">6.0 and above</option>
                <option value="7">7.0 and above</option>
                <option value="8">8.0 and above</option>
              </Select>
              <p className="text-[11px] leading-snug text-faint">
                Only titles the provider has actually scored appear here.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="filter-sort" className="text-[12.5px] font-medium">
                Sort by
              </label>
              <Select
                id="filter-sort"
                value={get('sort') || 'popularity'}
                onChange={(event) => setParam('sort', event.target.value)}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
              <Button variant="ghost" size="sm" onClick={clearAll}>
                Clear all
              </Button>
              <Button variant="primary" size="sm" onClick={close}>
                Done
              </Button>
            </div>
            {pending ? <p className="text-[11.5px] text-faint">Updating results…</p> : null}
          </div>
        )}
      </Popover>

      <div className="inline-flex items-center gap-2 rounded-lg border border-line bg-ground/60 px-3 py-2">
        <label htmlFor="inline-sort" className="text-[12.5px] text-muted">
          Sort
        </label>
        <select
          id="inline-sort"
          value={get('sort') || 'popularity'}
          onChange={(event) => setParam('sort', event.target.value)}
          className="bg-transparent text-[12.5px] font-medium text-fg outline-none"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value} className="bg-surface">
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {children}
    </div>
  );
}


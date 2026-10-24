'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { isSiteTrigger } from '@/config/brand';
import { IconClose, IconFilm, IconSearch, IconTv } from '@/components/ui/icon';
import { languageName } from '@/lib/format';

interface Suggestion {
  id: string;
  title: string;
  kind: 'movie' | 'series';
  year: number | null;
  posterUrl: string | null;
  genres: string[];
}

/**
 * Search input with debounced, cancellable live suggestions.
 *
 * Every keystroke aborts the previous request, so a fast typist never sees
 * results for a prefix they have already moved past.
 */
export function SearchField({
  autoFocus = false,
  placeholder = 'Search titles, people, genres',
  onSubmitted,
  className,
  compact = false,
}: {
  autoFocus?: boolean;
  placeholder?: string;
  onSubmitted?: () => void;
  className?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listId = useId();

  const runSearch = useCallback(async (value: string) => {
    abortRef.current?.abort();
    if (value.trim().length < 2) {
      setSuggestions([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const response = await fetch(
        `/api/search/suggest?q=${encodeURIComponent(value.trim())}&limit=6`,
        { signal: controller.signal },
      );
      if (!response.ok) return;
      const body = (await response.json()) as { results: Suggestion[] };
      if (controller.signal.aborted) return;
      setSuggestions(body.results ?? []);
    } catch {
      /* aborted or offline: suggestions are optional, never blocking */
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void runSearch(query), 250);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && /^(INPUT|TEXTAREA)$/.test(target.tagName);
      if (event.key === '/' && !typing) {
        event.preventDefault();
        containerRef.current?.querySelector('input')?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const submit = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setOpen(false);

    // The site trigger. Typing `cinexa.stream` opens the site instead of
    // searching for it — the one phrase that should never be treated as a query.
    if (isSiteTrigger(trimmed)) {
      setQuery('');
      router.push('/home');
      onSubmitted?.();
      return;
    }

    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    onSubmitted?.();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, -1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const active = suggestions[activeIndex];
      if (active) {
        setOpen(false);
        router.push(`/title/${encodeURIComponent(active.id)}`);
        onSubmitted?.();
      } else {
        submit(query);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <div
        className={cn(
          'flex items-center gap-2 rounded-lg border border-line bg-ground/70 px-3',
          'transition-colors focus-within:border-accent/60 focus-within:ring-2 focus-within:ring-accent/20',
          compact ? 'h-9' : 'h-10',
        )}
      >
        <IconSearch size={16} className="shrink-0 text-faint" />
        <input
          type="search"
          role="combobox"
          aria-expanded={open && suggestions.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label="Search the catalog"
          autoFocus={autoFocus}
          value={query}
          placeholder={placeholder}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 140)}
          onKeyDown={onKeyDown}
          className="w-full bg-transparent text-sm text-fg outline-none placeholder:text-faint"
        />
        {loading ? (
          <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-faint border-t-transparent" />
        ) : query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              setSuggestions([]);
            }}
            className="shrink-0 text-faint transition-colors hover:text-fg"
          >
            <IconClose size={14} />
          </button>
        ) : null}
      </div>

      {open && suggestions.length > 0 ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-[70] mt-2 w-full overflow-hidden rounded-xl border border-line bg-surface shadow-pop animate-fade"
        >
          {suggestions.map((suggestion, index) => (
            <li key={suggestion.id} role="option" aria-selected={index === activeIndex}>
              <Link
                href={`/title/${encodeURIComponent(suggestion.id)}`}
                onClick={() => {
                  setOpen(false);
                  onSubmitted?.();
                }}
                onMouseEnter={() => setActiveIndex(index)}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 transition-colors',
                  index === activeIndex ? 'bg-white/8' : 'hover:bg-white/6',
                )}
              >
                <span className="flex h-11 w-8 shrink-0 items-center justify-center overflow-hidden rounded bg-elevated text-faint">
                  {suggestion.kind === 'series' ? <IconTv size={15} /> : <IconFilm size={15} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">{suggestion.title}</span>
                  <span className="block truncate text-[11.5px] text-faint">
                    {[suggestion.kind === 'series' ? 'Series' : 'Movie', suggestion.year, suggestion.genres[0]]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </Link>
            </li>
          ))}
          <li>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => submit(query)}
              className="flex w-full items-center gap-2 border-t border-line px-3 py-2.5 text-left text-[13px] font-medium text-accent hover:bg-white/6"
            >
              <IconSearch size={14} />
              See all results for “{query}”
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  );
}

export function languageLabel(code: string | null): string {
  return languageName(code);
}
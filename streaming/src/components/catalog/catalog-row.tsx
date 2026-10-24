'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { TitleSummary } from '@/types/catalog';
import { TitleCard, type CardSize } from './title-card';
import { IconChevronLeft, IconChevronRight } from '@/components/ui/icon';
import { Skeleton } from '@/components/ui/states';

export interface RowItem {
  title: TitleSummary;
  playable?: boolean;
}

/**
 * Horizontally scrollable row.
 *
 * Scroll-snap for touch and trackpad, discrete arrow buttons for desktop,
 * keyboard support (the scroller itself is focusable and arrow keys work
 * natively), and `scrollBy` rather than transforms so touch inertia is kept.
 */
export function CatalogRow({
  title,
  subtitle,
  href,
  items,
  size = 'medium',
  ranked = false,
  loading = false,
  emptyHint,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  items: RowItem[] | TitleSummary[];
  size?: CardSize;
  ranked?: boolean;
  loading?: boolean;
  emptyHint?: string;
  children?: ReactNode;
  className?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const normalized: RowItem[] = (items as Array<RowItem | TitleSummary>).map((item) =>
    'title' in item && typeof item.title === 'object'
      ? (item as RowItem)
      : { title: item as TitleSummary },
  );

  const sync = useCallback(() => {
    const element = scroller.current;
    if (!element) return;
    const max = element.scrollWidth - element.clientWidth;
    setAtStart(element.scrollLeft <= 4);
    setAtEnd(element.scrollLeft >= max - 4);
  }, []);

  useEffect(() => {
    sync();
    const element = scroller.current;
    if (!element) return;
    element.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('resize', sync);
    return () => {
      element.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [sync, normalized.length]);

  const scrollByPage = (direction: 1 | -1) => {
    const element = scroller.current;
    if (!element) return;
    element.scrollBy({ left: direction * element.clientWidth * 0.88, behavior: 'smooth' });
  };

  if (!loading && normalized.length === 0) {
    if (!emptyHint) return null;
    return (
      <section className={cn('mb-[var(--row-gap)]', className)}>
        <RowHeader title={title} href={href} subtitle={subtitle} />
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-[12.5px] text-muted">
          {emptyHint}
        </p>
      </section>
    );
  }

  return (
    <section className={cn('group/row relative mb-[var(--row-gap)]', className)} aria-label={title}>
      <RowHeader title={title} href={href} subtitle={subtitle} />

      <div className="relative">
        <div
          ref={scroller}
          tabIndex={0}
          role="group"
          aria-label={`${title} — scrollable list`}
          className={cn(
            'flex gap-3.5 overflow-x-auto overscroll-x-contain scroll-smooth pb-2',
            'snap-x snap-mandatory',
            // The scrollbar stays visible; page scrolling is never disabled.
            '[scrollbar-width:thin]',
          )}
          style={{ scrollPaddingLeft: 'var(--pad-x)' }}
        >
          <span aria-hidden="true" className="w-0 shrink-0" />
          {loading
            ? Array.from({ length: 8 }).map((_, index) => (
                <div key={index} className={cn('shrink-0 snap-start', size === 'large' ? 'w-[172px] sm:w-[196px]' : size === 'small' ? 'w-[132px] sm:w-[148px]' : 'w-[150px] sm:w-[172px]')}>
                  <Skeleton className="aspect-[2/3] w-full rounded-[10px]" />
                  <Skeleton className="mt-2 h-3 w-4/5" />
                </div>
              ))
            : normalized.map((item, index) => (
                <div key={item.title.id} className="shrink-0 snap-start">
                  <TitleCard
                    title={item.title}
                    size={size}
                    playable={item.playable}
                    rank={ranked ? index + 1 : undefined}
                  />
                </div>
              ))}
          <span aria-hidden="true" className="w-2 shrink-0" />
        </div>

        {normalized.length > 3 ? (
          <>
            <button
              type="button"
              onClick={() => scrollByPage(-1)}
              disabled={atStart}
              aria-label={`Scroll ${title} left`}
              className={cn(
                'absolute -left-3 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center',
                'rounded-full border border-line bg-chrome/90 text-fg shadow-lift backdrop-blur',
                'transition-opacity duration-200 lg:flex',
                atStart ? 'pointer-events-none opacity-0' : 'opacity-0 group-hover/row:opacity-100 hover:bg-chrome focus-visible:opacity-100',
              )}
            >
              <IconChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={() => scrollByPage(1)}
              disabled={atEnd}
              aria-label={`Scroll ${title} right`}
              className={cn(
                'absolute -right-3 top-1/2 z-20 hidden h-9 w-9 -translate-y-1/2 items-center justify-center',
                'rounded-full border border-line bg-chrome/90 text-fg shadow-lift backdrop-blur',
                'transition-opacity duration-200 lg:flex',
                atEnd ? 'pointer-events-none opacity-0' : 'opacity-0 group-hover/row:opacity-100 hover:bg-chrome focus-visible:opacity-100',
              )}
            >
              <IconChevronRight size={18} />
            </button>
          </>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function RowHeader({ title, href, subtitle }: { title: string; href?: string; subtitle?: string }) {
  return (
    <div className="mb-2.5 flex items-baseline gap-3 px-[var(--pad-x)]">
      <h2 className="text-[17px] font-bold tracking-tight md:text-[19px]">{title}</h2>
      {subtitle ? (
        <p className="min-w-0 flex-1 truncate text-[12px] text-muted">{subtitle}</p>
      ) : null}
      {href ? (
        <Link
          href={href}
          className="ml-auto shrink-0 text-[12px] font-medium text-muted transition-colors hover:text-fg"
        >
          Explore all →
        </Link>
      ) : null}
    </div>
  );
}
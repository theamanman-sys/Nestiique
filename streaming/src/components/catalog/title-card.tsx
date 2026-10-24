'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { cn } from '@/lib/cn';
import type { TitleSummary } from '@/types/catalog';
import { formatRuntime } from '@/lib/format';
import { Artwork, PosterFrame } from '@/components/artwork';
import { useLibrary, toSnapshot } from '@/components/providers/library-provider';
import { IconBookmark, IconCheck, IconInfo, IconPlay } from '@/components/ui/icon';
import { Badge } from '@/components/ui/states';

export type CardSize = 'small' | 'medium' | 'large';

export function cardWidth(size: CardSize): string {
  switch (size) {
    case 'small':
      return 'w-[132px] sm:w-[148px]';
    case 'large':
      return 'w-[172px] sm:w-[196px]';
    case 'medium':
    default:
      return 'w-[150px] sm:w-[172px]';
  }
}

export function TitleCard({
  title,
  size = 'medium',
  rank,
  playable = false,
  className,
}: {
  title: TitleSummary;
  size?: CardSize;
  /** 1-based position; renders the large ranking numeral beside the poster. */
  rank?: number;
  playable?: boolean;
  className?: string;
}) {
  const { isInWatchlist, toggleWatchlist, getProgress } = useLibrary();
  const router = useRouter();

  const width = useMemo(() => cardWidth(size), [size]);
  const saved = isInWatchlist(title.id);
  const progress = getProgress(title.id);
  const percent =
    progress && progress.durationSeconds && progress.durationSeconds > 0
      ? Math.min(100, (progress.positionSeconds / progress.durationSeconds) * 100)
      : 0;

  const meta = [
    title.year,
    title.certification,
    formatRuntime(title.runtimeMinutes),
    title.voteAverage != null ? `${title.voteAverage.toFixed(1)}` : null,
  ].filter(Boolean);

  const href = `/title/${encodeURIComponent(title.id)}`;

  // Ranked rows reserve space for the numeral *inside* the scroll item, so the
  // horizontal scroller never clips it.
  const rankedWidth = rank
    ? width.replace('w-[', 'w-[calc(var(--rank-w,2.1rem)+').replace(']', 'px)]')
    : width;

  return (
    <div
      className={cn('group relative shrink-0', rankedWidth, className)}
      // Off-screen cards skip layout and paint. A full homepage mounts ~300
      // cards; without this the browser lays out every one of them up front.
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 300px' }}
    >
      {rank ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-1/2 z-20 -translate-y-1/2 select-none text-[3.4rem] font-black leading-none tracking-tighter text-transparent [-webkit-text-stroke:1.5px_var(--line-strong)] md:text-[4rem]"
        >
          {rank}
        </span>
      ) : null}

      <Link
        href={href}
        className={cn('relative block focus-visible:outline-none', rank && 'ml-[2.6rem]')}
        aria-label={`Number ${rank}. ${title.title}${title.year ? ` (${title.year})` : ''}`}
      >
        <PosterFrame className="transition-transform duration-300 ease-cinema group-hover:scale-[1.05] group-focus-within:scale-[1.05]">
          <Artwork
            src={title.posterUrl}
            alt={title.title}
            seed={title.id}
            sizes="(max-width: 640px) 40vw, 18vw"
            priority
          />

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/92 via-black/25 to-transparent opacity-0 transition-opacity duration-250 group-hover:opacity-100 group-focus-within:opacity-100"
          />

          {playable ? (
            <span className="absolute left-2 top-2">
              <Badge tone="accent">Playable</Badge>
            </span>
          ) : null}

          {title.kind === 'series' ? (
            <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white/85 backdrop-blur-sm">
              Series
            </span>
          ) : null}

          {/* Hover / focus panel — transform-only, so the row never reflows. */}
          <span className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 p-2.5 opacity-0 transition-all duration-250 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100">
            <span className="block truncate text-[12.5px] font-semibold leading-tight text-white">
              {title.title}
            </span>
            {meta.length > 0 ? (
              <span className="mt-0.5 block text-[10.5px] text-white/70">{meta.join(' · ')}</span>
            ) : null}
            {title.overview ? (
              <span className="mt-1.5 line-clamp-3 block text-[11px] leading-snug text-white/65">
                {title.overview}
              </span>
            ) : null}
            <span className="mt-2 flex items-center gap-1.5">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-accent text-accent-ink">
                <IconPlay size={13} />
              </span>
              <span
                role="button"
                tabIndex={0}
                aria-label={saved ? 'Remove from my list' : 'Add to my list'}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void toggleWatchlist(title.id, toSnapshot(title));
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    void toggleWatchlist(title.id, toSnapshot(title));
                  }
                }}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-white/25 bg-black/50 text-white transition-colors hover:bg-black/75"
              >
                {saved ? <IconCheck size={13} /> : <IconBookmark size={13} />}
              </span>
              <span
                role="button"
                tabIndex={0}
                aria-label={`More info about ${title.title}`}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  router.push(href);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    router.push(href);
                  }
                }}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-white/25 bg-black/50 text-white transition-colors hover:bg-black/75"
              >
                <IconInfo size={13} />
              </span>
            </span>
          </span>

          {percent > 0 ? (
            <span className="absolute inset-x-0 bottom-0 h-[3px] bg-white/25">
              <span className="block h-full bg-accent" style={{ width: `${percent}%` }} />
            </span>
          ) : null}
        </PosterFrame>
      </Link>
    </div>
  );
}
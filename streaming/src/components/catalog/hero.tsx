'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import { formatRuntime, languageName } from '@/lib/format';
import type { TitleSummary } from '@/types/catalog';
import { Artwork } from '@/components/artwork';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/states';
import { IconBookmark, IconCheck, IconInfo, IconPlay } from '@/components/ui/icon';
import { useLibrary, toSnapshot } from '@/components/providers/library-provider';
import { useSettings } from '@/components/providers/settings-provider';

export interface FeaturedTitle {
  title: TitleSummary;
  playable: boolean;
  logoAvailable: boolean;
  preview: { url: string; mimeType: string } | null;
}

const ROTATE_MS = 9000;

/**
 * Cinematic hero.
 *
 * Cross-fades between featured titles, honours reduced-motion and the viewer's
 * autoplay-previews preference, and only plays a preview when the media manifest
 * actually declares one. No invented logo art, no stock footage.
 */
export function Hero({ featured }: { featured: FeaturedTitle[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [previewOn, setPreviewOn] = useState(false);
  const { settings } = useSettings();
  const { isInWatchlist, toggleWatchlist } = useLibrary();
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const count = featured.length;
  const current = featured[Math.min(index, Math.max(0, count - 1))];

  const reduceMotion =
    settings.playback.reduceMotion || settings.appearance.animation !== 'full' || settings.privacy.reducedMotion;

  const go = useCallback(
    (next: number) => {
      if (count < 2) return;
      setIndex(((next % count) + count) % count);
    },
    [count],
  );

  useEffect(() => {
    if (paused || count < 2 || reduceMotion) return;
    timer.current = setTimeout(() => go(index + 1), ROTATE_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [index, paused, count, go, reduceMotion]);

  // Never carry a preview across a slide change.
  useEffect(() => {
    setPreviewOn(false);
  }, [index]);

  const previewsAllowed = settings.playback.autoplayPreviews && !reduceMotion;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (previewOn && current?.preview) {
      video.play().catch(() => setPreviewOn(false));
    } else {
      video.pause();
    }
  }, [previewOn, current?.preview]);

  if (!current) return null;

  const { title } = current;
  const saved = isInWatchlist(title.id);
  const href = `/title/${encodeURIComponent(title.id)}`;
  const playHref = current.playable ? `/watch/${encodeURIComponent(title.id)}` : href;

  const meta = [
    title.year,
    title.certification,
    formatRuntime(title.runtimeMinutes),
    title.genres.slice(0, 3).join(' • '),
    title.originalLanguage ? languageName(title.originalLanguage) : null,
    title.voteAverage != null ? `★ ${title.voteAverage.toFixed(1)}` : null,
  ].filter(Boolean);

  return (
    <section
      aria-label="Featured"
      className="relative isolate -mt-[var(--hero-lift,var(--header-h))] min-h-[75vh] w-full overflow-hidden lg:min-h-[90vh]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {/* Backdrops */}
      {featured.map((item, itemIndex) => (
        <div
          key={item.title.id}
          aria-hidden={itemIndex !== index}
          className={cn(
            'absolute inset-0 transition-opacity duration-[900ms] ease-cinema',
            itemIndex === index ? 'opacity-100' : 'opacity-0',
          )}
        >
          <Artwork
            src={item.title.backdropUrl}
            alt=""
            seed={item.title.id}
            kind="backdrop"
            priority={itemIndex === 0}
            sizes="100vw"
            className={cn(
              'h-full w-full object-cover',
              item.title.backdropUrl ? '' : 'scale-105 blur-[2px]',
            )}
          />
          {itemIndex === index && item.preview && previewOn && previewsAllowed ? (
            <video
              ref={videoRef}
              src={item.preview.url}
              muted
              loop
              playsInline
              preload="none"
              aria-label={`Preview of ${item.title.title}`}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : null}
        </div>
      ))}

      {/* Readability gradients */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-ground via-ground/60 to-transparent"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-ground via-ground/50 to-transparent"
      />
      <div aria-hidden="true" className="grain absolute inset-0" />

      <div className="relative flex min-h-[75vh] flex-col justify-end px-[var(--pad-x)] pb-12 pt-28 lg:min-h-[90vh] lg:pb-24">
        <div key={title.id} className="max-w-2xl animate-rise">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Badge tone="accent">Featured</Badge>
            {title.kind === 'series' ? <Badge>Series</Badge> : null}
            {!current.playable ? <Badge>Metadata only</Badge> : null}
          </div>

          <h1 className="text-balance text-[2.6rem] font-black leading-[1.0] tracking-tight drop-shadow-2xl sm:text-6xl lg:text-[4rem]">
            {title.title}
          </h1>
          {title.tagline ? (
            <p className="mt-2 text-[14px] italic text-muted">{title.tagline}</p>
          ) : null}

          <p className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] font-medium text-white/70">
            {meta.map((value, metaIndex) => (
              <span key={String(value) + metaIndex} className="flex items-center gap-2">
                {metaIndex > 0 ? <span className="text-faint">·</span> : null}
                {value}
              </span>
            ))}
          </p>

          <p className="mt-4 max-w-xl text-pretty text-[15px] leading-relaxed text-white/90">
            {title.overview || 'No synopsis was provided by the metadata provider for this title.'}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-2.5">
            <Button variant="primary" size="lg" onClick={() => router.push(playHref)}>
              <IconPlay size={17} />
              {current.playable ? 'Play' : 'View details'}
            </Button>
            <Button variant="glass" size="lg" onClick={() => router.push(href)}>
              <IconInfo size={17} />
              More Info
            </Button>
            <Button
              variant="glass"
              size="lg"
              onClick={() => void toggleWatchlist(title.id, toSnapshot(title))}
              aria-pressed={saved}
            >
              {saved ? <IconCheck size={17} /> : <IconBookmark size={17} />}
              {saved ? 'In My List' : 'My List'}
            </Button>
            {current.preview && previewsAllowed ? (
              <Button variant="ghost" size="lg" onClick={() => setPreviewOn((value) => !value)}>
                {previewOn ? 'Stop preview' : 'Play preview'}
              </Button>
            ) : null}
          </div>

          {current.preview ? (
            <p className="mt-3 text-[11px] text-white/40">
              Preview plays muted. Turn it off in Settings › Playback.
            </p>
          ) : null}
        </div>

        {/* Slide selector */}
        {count > 1 ? (
          <div className="mt-8 flex items-center gap-2">
            {featured.map((item, itemIndex) => (
              <button
                key={item.title.id}
                type="button"
                onClick={() => go(itemIndex)}
                aria-label={`Show ${item.title.title}`}
                aria-current={itemIndex === index ? 'true' : undefined}
                className="group/dot py-2"
              >
                <span
                  className={cn(
                    'block h-[3px] rounded-full transition-all duration-300',
                    itemIndex === index ? 'w-9 bg-accent' : 'w-4 bg-white/30 group-hover/dot:bg-white/60',
                  )}
                />
              </button>
            ))}
            <Link
              href="/browse"
              className="ml-3 text-[12px] font-medium text-white/55 transition-colors hover:text-white"
            >
              Browse everything →
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}

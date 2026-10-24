'use client';

import { useState, type CSSProperties } from 'react';
import { cn } from '@/lib/cn';

/**
 * Artwork with a designed fallback.
 *
 * Real artwork comes from the metadata provider. When it is missing — or when
 * the image request fails — the component renders a deterministic, on-brand
 * gradient plate with the title set in type, never a broken-image glyph.
 */

function hash(input: string): number {
  let value = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    value ^= input.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return Math.abs(value);
}

export function artworkGradient(seed: string): { a: string; b: string; c: string } {
  const value = hash(seed);
  const hue = value % 360;
  const a = `hsl(${hue} 42% 26%)`;
  const b = `hsl(${(hue + 28) % 360} 38% 13%)`;
  const c = `hsl(${(hue + 200) % 360} 30% 9%)`;
  return { a, b, c };
}

/** Rewrite a TMDB image URL into a responsive srcset at real CDN widths. */
export function tmdbSrcSet(url: string | null): string | undefined {
  if (!url) return undefined;
  const match = /^(https:\/\/image\.tmdb\.org\/t\/p)\/w\d+\/(.+)$/.exec(url);
  if (!match) return undefined;
  const [, base, tail] = match;
  return [342, 500, 780, 1280]
    .map((width) => `${base}/w${width}/${tail} ${width}w`)
    .join(', ');
}

interface ArtworkProps {
  src: string | null;
  alt: string;
  seed: string;
  className?: string;
  sizes?: string;
  priority?: boolean;
  kind?: 'poster' | 'backdrop';
}

export function Artwork({ src, alt, seed, className, sizes, priority = false, kind = 'poster' }: ArtworkProps) {
  const [failed, setFailed] = useState(false);
  const { a, b, c } = artworkGradient(seed);
  const style = {
    '--fb-a': a,
    '--fb-b': b,
    '--fb-c': c,
  } as CSSProperties;

  if (!src || failed) {
    return (
      <div
        className={cn('artwork-fallback relative flex h-full w-full items-end overflow-hidden', className)}
        style={style}
        role="img"
        aria-label={alt}
      >
        <span
          aria-hidden="true"
          className="absolute inset-0 opacity-60"
          style={{
            background:
              'radial-gradient(120% 80% at 20% 0%, color-mix(in srgb, var(--fb-a) 85%, transparent), transparent 60%)',
          }}
        />
        <span
          aria-hidden="true"
          className={cn(
            'absolute inset-0 grain',
            kind === 'poster' ? 'opacity-100' : 'opacity-70',
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            'relative line-clamp-3 px-3 pb-3 font-semibold tracking-tight text-white/80 drop-shadow',
            kind === 'poster' ? 'text-[13px]' : 'text-xl',
          )}
        >
          {alt}
        </span>
      </div>
    );
  }

  return (
    // Remote catalog artwork is resized by the provider CDN (see tmdbSrcSet),
    // so it is served directly rather than through the image optimisation proxy.
    <img
      src={src}
      srcSet={tmdbSrcSet(src)}
      sizes={sizes ?? '(max-width: 640px) 40vw, 20vw'}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      onError={() => setFailed(true)}
      className={cn('h-full w-full object-cover', className)}
    />
  );
}

export function PosterFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'relative aspect-[2/3] overflow-hidden rounded-[10px] bg-elevated',
        'ring-1 ring-inset ring-white/8',
        className,
      )}
    >
      {children}
    </div>
  );
}
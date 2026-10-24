'use client';

import { useState } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/cn';
import { brand } from '@/config/brand';
import { IconLogo } from '@/components/ui/icon';

/**
 * The one logo slot every surface uses.
 *
 * Renders the photographic logo when `brand.logoImage` points at a file, and
 * the drawn CINEXA monogram otherwise. Swapping between the two is a one-line change
 * in `src/config/brand.ts` — no component needs to know which is in use.
 *
 * If the photograph is missing or cannot be decoded, the drawn mark takes over
 * rather than leaving a broken image on the page.
 */
export function BrandLogo({
  size = 28,
  className,
  priority = false,
}: {
  size?: number;
  className?: string;
  /** Set on above-the-fold instances so the browser does not defer the fetch. */
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (brand.logoImage && !failed) {
    return (
      <Image
        src={brand.logoImage}
        alt=""
        width={size}
        height={size}
        priority={priority}
        onError={() => setFailed(true)}
        className={cn('rounded-md object-cover', className)}
        style={{ width: size, height: size }}
      />
    );
  }

  return <IconLogo size={size} className={className} />;
}

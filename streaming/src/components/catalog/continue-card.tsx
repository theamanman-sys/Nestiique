'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/cn';
import { formatClock } from '@/lib/format';
import { Artwork } from '@/components/artwork';
import { useToast } from '@/components/providers/toast-provider';
import { IconPlay } from '@/components/ui/icon';

/** Landscape resume card: 16:9 still, elapsed bar, one tap back into playback. */
export function ContinueCard({
  titleId,
  title,
  kind,
  posterUrl,
  backdropUrl,
  overview,
  genres,
  year,
  positionSeconds,
  durationSeconds,
  playable = true,
  onRemove,
}: {
  titleId: string;
  title: string;
  kind: 'movie' | 'series';
  posterUrl: string | null;
  backdropUrl: string | null;
  overview: string;
  genres: string[];
  year: number | null;
  positionSeconds: number;
  durationSeconds: number | null;
  playable?: boolean;
  onRemove?: () => void;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const percent =
    durationSeconds && durationSeconds > 0
      ? Math.min(100, Math.round((positionSeconds / durationSeconds) * 100))
      : 0;
  const href = `/watch/${encodeURIComponent(titleId)}`;

  return (
    <div className="group relative overflow-hidden rounded-xl border border-line bg-elevated/50 transition-colors hover:border-line-strong">
      <Link href={playable ? href : `/title/${encodeURIComponent(titleId)}`} className="block">
        <div className="relative aspect-video w-full overflow-hidden">
          <Artwork
            src={backdropUrl ?? posterUrl}
            alt={title}
            seed={titleId}
            kind="backdrop"
            sizes="(max-width: 640px) 50vw, 25vw"
            className="transition-transform duration-300 group-hover:scale-105"
          />
          <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/85 to-transparent" />
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-[3px] bg-white/25"
          >
            <span className="block h-full bg-accent" style={{ width: `${percent}%` }} />
          </span>
          <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-accent-ink shadow-lift">
              <IconPlay size={18} />
            </span>
          </span>
          <span className="absolute bottom-2 left-2 rounded bg-black/65 px-1.5 py-0.5 text-[10.5px] font-medium text-white/85 backdrop-blur-sm">
            {formatClock(positionSeconds)} left
          </span>
        </div>
        <div className="p-3">
          <p className="truncate text-[13px] font-semibold leading-tight">{title}</p>
          <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-faint">
            {overview || [kind === 'series' ? 'Series' : 'Movie', year, genres[0]].filter(Boolean).join(' · ')}
          </p>
        </div>
      </Link>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-end p-1.5 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
        <button
          type="button"
          aria-label={`Remove ${title} from continue watching`}
          onClick={() => {
            if (onRemove) onRemove();
            else notify('Removing progress…', 'info');
            void fetch('/api/library/progress', {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ titleId }),
            })
              .then((response) => {
                if (response.ok) router.refresh();
                else notify('Could not clear progress', 'error');
              })
              .catch(() => notify('Could not clear progress', 'error'));
          }}
          className={cn(
            'rounded-md bg-black/70 px-2 py-1 text-[11px] font-medium text-white/80 backdrop-blur-sm',
            'transition-colors hover:bg-black hover:text-white',
          )}
        >
          Remove
        </button>
      </div>
    </div>
  );
}
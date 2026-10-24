'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { cn } from '@/lib/cn';
import { formatRuntime } from '@/lib/format';
import type { EpisodeSummary } from '@/types/catalog';
import { Artwork } from '@/components/artwork';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/states';
import { IconPlay } from '@/components/ui/icon';

interface EpisodeRow extends EpisodeSummary {
  playable: boolean;
}

export function SeasonEpisodes({
  titleId,
  seasons,
  seasonNumber,
  onSeasonChange,
}: {
  titleId: string;
  seasons: Array<{ seasonNumber: number; name: string; episodeCount: number }>;
  seasonNumber: number;
  onSeasonChange: (season: number) => void;
}) {
  const router = useRouter();
  const [episodes, setEpisodes] = useState<EpisodeRow[] | null>(null);
  const [supported, setSupported] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setEpisodes(null);
    setError(null);
    try {
      const response = await fetch(
        `/api/title/episodes?id=${encodeURIComponent(titleId)}&season=${seasonNumber}`,
      );
      const body = (await response.json()) as {
        episodes?: EpisodeRow[];
        supported?: boolean;
        reason?: string;
        error?: string;
      };
      setSupported(body.supported ?? true);
      setEpisodes(body.episodes ?? []);
      if (body.error) setError(body.error);
    } catch {
      setError('The episode list could not be loaded.');
      setEpisodes([]);
    }
  }, [titleId, seasonNumber]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section aria-label="Episodes" className="mb-[var(--row-gap)]">
      <div className="mb-3 flex flex-wrap items-center gap-3 px-[var(--pad-x)]">
        <h2 className="text-[17px] font-bold tracking-tight md:text-[19px]">Episodes</h2>
        {seasons.length > 1 ? (
          <div className="inline-flex flex-wrap gap-1 rounded-lg border border-line bg-ground/60 p-1">
            {seasons.map((season) => (
              <button
                key={season.seasonNumber}
                type="button"
                onClick={() => onSeasonChange(season.seasonNumber)}
                aria-pressed={season.seasonNumber === seasonNumber}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
                  season.seasonNumber === seasonNumber
                    ? 'bg-accent text-accent-ink'
                    : 'text-muted hover:bg-white/6 hover:text-fg',
                )}
              >
                S{season.seasonNumber}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="px-[var(--pad-x)]">
        {!supported ? (
          <EmptyState
            title="No episode data from this source"
            description="The connected catalog describes this series but does not publish episode lists. Connect a live metadata provider to see seasons and episodes."
          />
        ) : error ? (
          <EmptyState title="Episodes unavailable" description={error} />
        ) : episodes === null ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-24 w-full rounded-xl" />
            ))}
          </div>
        ) : episodes.length === 0 ? (
          <EmptyState
            title={`Season ${seasonNumber} is empty`}
            description="The provider returned no episodes for this season."
          />
        ) : (
          <ul className="space-y-2">
            {episodes.map((episode) => (
              <li
                key={episode.id}
                className="flex gap-3.5 rounded-xl border border-line bg-elevated/35 p-2.5 transition-colors hover:border-line-strong"
              >
                <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-elevated sm:w-44">
                  <Artwork
                    src={episode.stillUrl}
                    alt={episode.name}
                    seed={episode.id}
                    kind="backdrop"
                    sizes="180px"
                  />
                  {episode.playable ? (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/35 opacity-0 transition-opacity hover:opacity-100">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-accent-ink">
                        <IconPlay size={15} />
                      </span>
                    </span>
                  ) : null}
                </div>
                <div className="min-w-0 flex-1 py-0.5">
                  <div className="flex items-baseline gap-2">
                    <span className="text-[11.5px] font-semibold text-faint">
                      E{episode.episodeNumber}
                    </span>
                    <p className="truncate text-[13.5px] font-semibold">{episode.name}</p>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-muted">
                    {episode.overview || 'No synopsis for this episode.'}
                  </p>
                  <div className="mt-2 flex items-center gap-3">
                    {episode.runtimeMinutes ? (
                      <span className="text-[11.5px] text-faint">
                        {formatRuntime(episode.runtimeMinutes)}
                      </span>
                    ) : null}
                    {episode.voteAverage != null ? (
                      <span className="text-[11.5px] text-faint">★ {episode.voteAverage.toFixed(1)}</span>
                    ) : null}
                    <Button
                      size="sm"
                      variant={episode.playable ? 'primary' : 'secondary'}
                      disabled={!episode.playable}
                      onClick={() =>
                        router.push(
                          episode.playable
                            ? `/watch/${encodeURIComponent(titleId)}?season=${seasonNumber}&episode=${episode.episodeNumber}`
                            : `/title/${encodeURIComponent(titleId)}`,
                        )
                      }
                    >
                      {episode.playable ? 'Play' : 'Not available'}
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
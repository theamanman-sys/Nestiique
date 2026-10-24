'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useRef } from 'react';
import type { LibraryTitleSnapshot, PlaybackSettings } from '@/types/app';
import type { MediaSource } from '@/types/catalog';
import { VideoPlayer } from '@/components/player/video-player';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

/**
 * Playback screen.
 *
 * Owns the full-screen chrome and turns raw player time into persisted progress.
 * Progress is written every 10 seconds and once more when the player pauses or
 * the route unmounts.
 */
export function WatchScreen({
  titleId,
  titleName,
  subtitle,
  posterUrl,
  media,
  snapshot,
  startAtSeconds,
  nextEpisode,
  defaultSpeed,
  autoplayNext,
  startBehaviour,
  availabilityMessage,
}: {
  titleId: string;
  titleName: string;
  subtitle?: string;
  posterUrl: string | null;
  media: MediaSource[];
  snapshot: LibraryTitleSnapshot;
  startAtSeconds: number | null;
  nextEpisode?: { label: string; href: string } | null;
  defaultSpeed: number;
  autoplayNext: boolean;
  startBehaviour: PlaybackSettings['startBehaviour'];
  availabilityMessage: string | null;
}) {
  const router = useRouter();
  const lastSent = useRef(0);

  const report = useCallback(
    (seconds: number, duration: number) => {
      // Throttle: a pause/unmount report always wins, periodic reports skip
      // anything within a second of the last write.
      const now = Date.now();
      if (now - lastSent.current < 900 && seconds > 0) return;
      lastSent.current = now;
      void fetch('/api/library/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titleId,
          positionSeconds: Math.floor(seconds),
          durationSeconds: duration > 0 ? Math.floor(duration) : null,
          episodeId: null,
          snapshot,
        }),
        keepalive: true,
      }).catch(() => undefined);
    },
    [snapshot, titleId],
  );

  if (media.length === 0) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-black px-6">
        <EmptyState
          className="border-white/15 bg-white/5 text-white"
          title="This title is not playable here"
          description={
            availabilityMessage ??
            'This deployment holds no licence to stream this title, so the Play button stays disabled.'
          }
          action={
            <Button variant="secondary" size="sm" onClick={() => router.push(`/title/${encodeURIComponent(titleId)}`)}>
              Back to title
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-black">
      <VideoPlayer
        media={media}
        posterUrl={posterUrl}
        titleName={titleName}
        subtitle={subtitle}
        startAtSeconds={startAtSeconds}
        nextEpisode={nextEpisode ?? null}
        onProgress={report}
        onEnded={() => {
          lastSent.current = 0;
        }}
        defaultSpeed={defaultSpeed}
        autoplayNext={autoplayNext}
        startBehaviour={startBehaviour}
        onExit={() => router.push(`/title/${encodeURIComponent(titleId)}`)}
      />
      <p className="px-6 py-6 text-center text-[11.5px] text-white/35">
        Keyboard: space play/pause · ← → 5s · ↑ ↓ volume · M mute · F fullscreen · C subtitles ·
        P picture-in-picture · 0–9 seek · Esc back
      </p>
    </div>
  );
}
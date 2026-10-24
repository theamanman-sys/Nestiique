import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getDetails } from '@/server/catalog';
import { getActiveViewer } from '@/server/auth';
import { getSettings } from '@/server/db/repository';
import { getProgress } from '@/server/db/repository';
import { mediaForEpisode } from '@/server/media/manifest';
import { parseIntParam } from '@/server/params';
import { WatchScreen } from '@/components/player/watch-screen';
import type { RawSearchParams } from '@/server/browse';
import { first } from '@/server/browse';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const details = await getDetails(decodeURIComponent(id));
  return { title: details ? `Watch ${details.title}` : 'Watch' };
}

export default async function WatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const { id } = await params;
  const titleId = decodeURIComponent(id);
  const details = await getDetails(titleId);
  if (!details) notFound();

  const viewer = await getActiveViewer();
  if (!viewer?.profile) notFound();
  const profileId = viewer.profile.id;

  const [settings, progress, query] = await Promise.all([
    getSettings(profileId),
    getProgress(profileId, titleId),
    searchParams,
  ]);

  const season = parseIntParam(first(query.season));
  const episode = parseIntParam(first(query.episode));

  const resolvedMedia =
    details.kind === 'series' && season != null && episode != null
      ? await mediaForEpisode(titleId, season, episode)
      : details.availability.media;

  /**
   * When the profile routes playback through this server, every source also
   * carries the server's own streaming URL. The player prefers it; the origin
   * URL stays as the fallback.
   */
  const media = settings.playback.routeThroughServer
    ? resolvedMedia.map((source) => ({
        ...source,
        streamUrl: `/api/stream/${encodeURIComponent(source.id)}`,
      }))
    : resolvedMedia;

  const label =
    season != null && episode != null
      ? `S${season} · E${episode}`
      : details.kind === 'series'
        ? 'Series'
        : details.year?.toString() ?? 'Film';

  const snapshot = {
    id: details.id,
    title: details.title,
    kind: details.kind,
    posterUrl: details.posterUrl,
    backdropUrl: details.backdropUrl,
    year: details.year,
    releaseDate: details.releaseDate,
    genres: details.genres,
    runtimeMinutes: details.runtimeMinutes,
    certification: details.certification,
    categories: details.categories,
    overview: details.overview,
  };

  return (
    <WatchScreen
      titleId={titleId}
      titleName={details.title}
      subtitle={label}
      posterUrl={details.backdropUrl ?? details.posterUrl}
      media={media}
      snapshot={snapshot}
      startAtSeconds={progress && !progress.completed ? progress.positionSeconds : null}
      nextEpisode={null}
      defaultSpeed={settings.playback.playbackSpeed}
      autoplayNext={settings.playback.autoplayNextEpisode}
        startBehaviour={settings.playback.startBehaviour}
      availabilityMessage={details.availability.message}
    />
  );
}
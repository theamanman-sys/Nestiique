import 'server-only';

/**
 * Locally generated trailers.
 *
 * Every title in the bundled development catalog ships with a trailer that was
 * cut from its own generated artwork by `scripts/generate-trailers.mjs`. The
 * files live in `public/media/trailers/` and are served by this deployment
 * itself, so the whole catalog is playable with no network, no account and no
 * licence fee.
 *
 * Two file shapes are understood:
 *
 *   `<slug>.mp4`            the title's own trailer
 *   `<slug>-s<season>e<episode>.mp4`   one episode's trailer
 *
 * The directory is scanned once and cached; the trailer set only changes when
 * the generator is run again.
 */

import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { DEV_TITLES } from '@/server/catalog/dev/dataset';
import { makeTitleId } from '@/server/catalog/provider';
import type { MediaSource, TitleKind } from '@/types/catalog';

/** The public folder of this deployment. */
export const PUBLIC_DIR = path.join(process.cwd(), 'public');

/** Where the generator writes trailers. */
export const TRAILER_DIR = path.join(PUBLIC_DIR, 'media', 'trailers');

/** The public URL prefix the trailers are served from. */
export const TRAILER_URL_PREFIX = '/media/trailers';

export interface LocalTrailer {
  /** The catalog slug this trailer belongs to. */
  slug: string;
  titleId: string;
  kind: TitleKind;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeName: string | null;
  /** Site-relative URL, e.g. `/media/trailers/1917.mp4`. */
  url: string;
  /** Absolute path on disk. */
  filePath: string;
  bytes: number;
}

interface TitleIndexEntry {
  slug: string;
  kind: TitleKind;
  episodes: Map<string, { seasonNumber: number; episodeNumber: number; name: string }>;
}

const TITLE_INDEX: Map<string, TitleIndexEntry> = new Map(
  DEV_TITLES.map((entry) => [
    entry.slug,
    {
      slug: entry.slug,
      kind: entry.kind,
      episodes: new Map(
        (entry.episodes ?? []).map((episode) => [
          `${episode.seasonNumber}x${episode.episodeNumber}`,
          {
            seasonNumber: episode.seasonNumber,
            episodeNumber: episode.episodeNumber,
            name: episode.name,
          },
        ]),
      ),
    },
  ]),
);

/** `1917-s1e2` → `{ slug: '1917', seasonNumber: 1, episodeNumber: 2 }` */
function parseFileName(name: string): { slug: string; seasonNumber: number | null; episodeNumber: number | null } | null {
  const episodeMatch = /^(.*)-s(\d+)e(\d+)$/.exec(name);
  if (episodeMatch) {
    return {
      slug: episodeMatch[1]!,
      seasonNumber: Number(episodeMatch[2]),
      episodeNumber: Number(episodeMatch[3]),
    };
  }
  return { slug: name, seasonNumber: null, episodeNumber: null };
}

let cached: LocalTrailer[] | null = null;

/**
 * Every trailer this deployment can play.
 *
 * Returns an empty array when the generator has not been run — the product
 * then honestly reports that a title is not licensed for playback rather than
 * offering a broken player.
 */
export async function listLocalTrailers(): Promise<LocalTrailer[]> {
  if (cached) return cached;

  let names: string[];
  try {
    names = await readdir(TRAILER_DIR);
  } catch {
    cached = [];
    return cached;
  }

  const found: LocalTrailer[] = [];
  for (const fileName of names) {
    if (!fileName.endsWith('.mp4')) continue;
    const parsed = parseFileName(fileName.slice(0, -'.mp4'.length));
    if (!parsed) continue;

    const title = TITLE_INDEX.get(parsed.slug);
    if (!title) continue;

    let episodeName: string | null = null;
    if (parsed.seasonNumber != null && parsed.episodeNumber != null) {
      const episode = title.episodes.get(`${parsed.seasonNumber}x${parsed.episodeNumber}`);
      if (!episode) continue;
      episodeName = episode.name;
    }

    const filePath = path.join(TRAILER_DIR, fileName);
    let bytes = 0;
    try {
      bytes = (await stat(filePath)).size;
    } catch {
      continue;
    }
    if (bytes === 0) continue;

    found.push({
      slug: parsed.slug,
      titleId: makeTitleId('dev', title.kind, parsed.slug),
      kind: title.kind,
      seasonNumber: parsed.seasonNumber,
      episodeNumber: parsed.episodeNumber,
      episodeName,
      url: `${TRAILER_URL_PREFIX}/${fileName}`,
      filePath,
      bytes,
    });
  }

  found.sort((a, b) => a.url.localeCompare(b.url));
  cached = found;
  return cached;
}

/**
 * The media sources for the local trailers.
 *
 * Each trailer becomes one playable source. The title's own trailer is the
 * feature presentation; an episode trailer is attached to its episode.
 */
export async function localTrailerSources(): Promise<MediaSource[]> {
  const trailers = await listLocalTrailers();

  return trailers.map((trailer) => {
    const isEpisode = trailer.seasonNumber != null && trailer.episodeNumber != null;
    const label = isEpisode
      ? `Episode trailer · S${trailer.seasonNumber} E${trailer.episodeNumber}`
      : 'Trailer';

    return {
      id: `local-trailer-${trailer.slug}${isEpisode ? `-s${trailer.seasonNumber}e${trailer.episodeNumber}` : ''}`,
      titleId: trailer.titleId,
      kind: trailer.kind,
      label,
      seasonNumber: trailer.seasonNumber,
      episodeNumber: trailer.episodeNumber,
      episodeName: trailer.episodeName,
      url: trailer.url,
      mimeType: 'video/mp4',
      container: 'mp4' as const,
      durationSeconds: null,
      license:
        'Generated in-house from this deployment’s own catalog artwork — free to watch, free to share.',
      licenseUrl: null,
      downloadable: true,
      renditions: [
        {
          id: `local-trailer-${trailer.slug}${
            isEpisode ? `-s${trailer.seasonNumber}e${trailer.episodeNumber}` : ''
          }-720`,
          label: `${label} · 720p`,
          url: trailer.url,
          mimeType: 'video/mp4',
          height: 720,
          bytes: trailer.bytes,
          bytesVerified: true,
        },
      ],
      subtitles: [],
      audioTracks: [],
      intro: null,
      preview: null,
    } satisfies MediaSource;
  });
}

/** True when a media URL points at this deployment's own public folder. */
export function isLocalMediaUrl(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//');
}

/**
 * Resolve a site-relative media path to a file on disk.
 *
 * Returns `null` for anything that is not a plain path inside the public
 * folder — in particular for `../` traversal attempts.
 */
export function localFileFor(url: string): string | null {
  if (!isLocalMediaUrl(url)) return null;
  const withoutQuery = url.split('?')[0]!.split('#')[0]!;
  const decoded = safeDecode(withoutQuery);
  if (!decoded) return null;
  const resolved = path.resolve(PUBLIC_DIR, decoded.replace(/^\/+/, ''));
  const root = path.resolve(PUBLIC_DIR);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

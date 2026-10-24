import 'server-only';

/**
 * Media manifest — the list of media this deployment is licensed to play.
 *
 * Metadata providers (TMDB, the development catalog) supply *information*.
 * They never supply *rights*. A title is playable only when the manifest maps
 * its id to a `MediaSource`, which is why the product can show an honest
 * "not available for playback in this deployment" state.
 *
 * The bundled default is this deployment's own generated trailers: every title
 * in the development catalog ships with a trailer cut from its own artwork and
 * served from `public/media/trailers`. Nothing is fetched from a third party,
 * so the whole catalog plays offline and at no cost.
 *
 * A manifest URL may be absolute (`https://…`) or site-relative (`/media/…`).
 * Site-relative URLs are resolved against the request origin when the server
 * has to fetch them, and resolve against the page origin in the browser.
 */

import { readFile, stat } from 'node:fs/promises';
import { z } from 'zod';
import { env } from '@/server/env';
import type { MediaSource, Rendition } from '@/types/catalog';
import { makeTitleId, parseTitleId, type TitleRef } from '@/server/catalog/provider';
import { isLocalMediaUrl, localFileFor, localTrailerSources } from './local-trailers';

/** A media URL: absolute, or a path inside this deployment. */
const mediaUrlSchema = z
  .string()
  .min(1)
  .refine(
    (value) => {
      if (isLocalMediaUrl(value)) return true;
      try {
        new URL(value);
        return true;
      } catch {
        return false;
      }
    },
    { message: 'must be an absolute URL or a site-relative path' },
  );

const renditionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  url: mediaUrlSchema,
  mimeType: z.string().default('video/mp4'),
  height: z.number().int().nonnegative().default(0),
});

const mediaSchema = z.object({
  id: z.string().min(1),
  titleId: z.string().min(1),
  kind: z.enum(['movie', 'series']),
  label: z.string().min(1),
  seasonNumber: z.number().int().nullable().default(null),
  episodeNumber: z.number().int().nullable().default(null),
  episodeName: z.string().nullable().default(null),
  url: mediaUrlSchema,
  mimeType: z.string().min(1),
  container: z.enum(['hls', 'dash', 'mp4', 'webm']),
  durationSeconds: z.number().int().positive().nullable().default(null),
  license: z.string().min(1),
  licenseUrl: z.string().url().nullable().default(null),
  downloadable: z.boolean().default(false),
  renditions: z.array(renditionSchema).default([]),
  subtitles: z
    .array(
      z.object({
        lang: z.string().min(2),
        label: z.string().min(1),
        url: z.string().url(),
        kind: z.literal('vtt').default('vtt'),
        default: z.boolean().optional(),
      }),
    )
    .default([]),
  audioTracks: z
    .array(
      z.object({
        lang: z.string().min(2),
        label: z.string().min(1),
        groupId: z.string().optional(),
        name: z.string().optional(),
      }),
    )
    .default([]),
  intro: z
    .object({ start: z.number().nonnegative(), end: z.number().nonnegative() })
    .nullable()
    .default(null),
  /** Optional muted preview clip used by the homepage hero. Opt-in only. */
  preview: z
    .object({
      url: mediaUrlSchema,
      mimeType: z.string().default('video/mp4'),
      license: z.string().min(1),
      licenseUrl: z.string().url().nullable().default(null),
    })
    .nullable()
    .default(null),
});

export const mediaManifestSchema = z.object({
  version: z.literal(1).default(1),
  sources: z.array(mediaSchema).default([]),
});

export type MediaManifest = z.infer<typeof mediaManifestSchema>;

/**
 * The default manifest: this deployment's own generated trailers.
 *
 * Nothing is fetched from a third party, so every title in the bundled
 * catalog is playable offline and at no cost. When `CINEXA_MEDIA_MANIFEST`
 * points at a file, that file wins and these are ignored.
 */
export async function defaultMediaManifest(): Promise<MediaManifest> {
  return {
    version: 1,
    sources: await localTrailerSources(),
  };
}

let cached: { manifest: MediaManifest; source: 'default' | 'file' } | null = null;

export async function getMediaManifest(): Promise<{ manifest: MediaManifest; source: 'default' | 'file' }> {
  if (cached) return cached;
  if (env.mediaManifestPath) {
    try {
      const raw = await readFile(env.mediaManifestPath, 'utf8');
      const parsed = mediaManifestSchema.parse(JSON.parse(raw));
      cached = { manifest: parsed, source: 'file' };
      return cached;
    } catch (error) {
      console.error('[cinexa] CINEXA_MEDIA_MANIFEST could not be loaded:', error);
      cached = { manifest: await defaultMediaManifest(), source: 'default' };
      return cached;
    }
  }
  cached = { manifest: await defaultMediaManifest(), source: 'default' };
  return cached;
}

export async function mediaForTitle(titleId: string): Promise<MediaSource[]> {
  const { manifest } = await getMediaManifest();
  return manifest.sources.filter((source) => source.titleId === titleId);
}

/** Media for a specific episode, falling back to the feature presentation. */
export async function mediaForEpisode(
  titleId: string,
  seasonNumber: number | null,
  episodeNumber: number | null,
): Promise<MediaSource[]> {
  const all = await mediaForTitle(titleId);
  if (seasonNumber == null || episodeNumber == null) return all;
  const exact = all.filter(
    (source) => source.seasonNumber === seasonNumber && source.episodeNumber === episodeNumber,
  );
  return exact.length > 0 ? exact : all.filter((source) => source.seasonNumber == null);
}

export function mediaSourceForRef(ref: TitleRef, sources: MediaSource[]): MediaSource | null {
  const target = makeTitleId(ref.providerId, ref.kind, ref.externalId);
  return sources.find((s) => s.titleId === target) ?? null;
}

export function refFromTitleId(titleId: string): TitleRef | null {
  return parseTitleId(titleId);
}

/** Find one media source by its id. */
export async function mediaSourceById(id: string): Promise<MediaSource | null> {
  const { manifest } = await getMediaManifest();
  return manifest.sources.find((source) => source.id === id) ?? null;
}

/**
 * The origins this server may fetch media from on behalf of a source.
 *
 * The manifest is the allow-list: a source's own URL and the URLs of its
 * renditions. `CINEXA_MEDIA_PROXY_ORIGINS` adds more, for a CDN that serves a
 * manifest's segments from a different host. Anything outside this list is
 * refused, which is what stops the proxy from becoming an open relay.
 *
 * A site-relative URL grants no external origin — it is served by this
 * deployment itself.
 */
export function allowedMediaOrigins(source: MediaSource): string[] {
  const origins = new Set<string>();
  const add = (value: string) => {
    if (isLocalMediaUrl(value)) return;
    try {
      origins.add(new URL(value).origin);
    } catch {
      /* a malformed URL grants nothing */
    }
  };
  add(source.url);
  for (const rendition of source.renditions) add(rendition.url);
  for (const origin of env.mediaProxyOrigins) add(origin);
  return [...origins];
}

/** True when a URL may be fetched on behalf of this source. */
export function isAllowedMediaUrl(source: MediaSource, url: string): boolean {
  // A site-relative URL is this deployment's own media: always allowed.
  if (isLocalMediaUrl(url)) return isLocalMediaUrl(source.url);
  try {
    return allowedMediaOrigins(source).includes(new URL(url).origin);
  } catch {
    return false;
  }
}

/**
 * Resolve a media URL against an origin.
 *
 * Site-relative URLs become absolute so the server can fetch them; absolute
 * URLs are returned unchanged.
 */
export function resolveMediaUrl(url: string, origin: string): string {
  if (!isLocalMediaUrl(url)) return url;
  try {
    return new URL(url, origin).toString();
  } catch {
    return url;
  }
}

// --- Real file sizes -------------------------------------------------------

const sizeCache = new Map<string, { bytes: number | null; checkedAt: number }>();
const SIZE_TTL = 1000 * 60 * 30;

/**
 * Ask the origin for the true `Content-Length`. Returns `null` when the server
 * withholds it — the UI then says "size not reported by the server" rather than
 * inventing an estimate.
 *
 * A site-relative URL is answered from the file on disk, which is exact.
 */
export async function contentLength(url: string): Promise<number | null> {
  const cachedSize = sizeCache.get(url);
  if (cachedSize && Date.now() - cachedSize.checkedAt < SIZE_TTL) return cachedSize.bytes;
  let bytes: number | null = null;

  const localFile = localFileFor(url);
  if (localFile) {
    try {
      const info = await stat(localFile);
      bytes = info.size > 0 ? info.size : null;
    } catch {
      bytes = null;
    }
    sizeCache.set(url, { bytes, checkedAt: Date.now() });
    return bytes;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: { Accept: '*/*' },
    });
    const header = response.headers.get('content-length');
    const value = header ? Number(header) : Number.NaN;
    bytes = Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    bytes = null;
  } finally {
    clearTimeout(timeout);
  }
  sizeCache.set(url, { bytes, checkedAt: Date.now() });
  return bytes;
}

/** Attach verified sizes to renditions for the download dialog. */
export async function verifyRenditions(renditions: Rendition[]): Promise<Rendition[]> {
  return Promise.all(
    renditions.map(async (rendition) => {
      const bytes = await contentLength(rendition.url);
      return bytes == null
        ? rendition
        : { ...rendition, bytes, bytesVerified: true };
    }),
  );
}
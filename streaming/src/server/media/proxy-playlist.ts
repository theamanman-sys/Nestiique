import 'server-only';

/**
 * HLS playlists, proxied.
 *
 * A playlist is not just a list of files — it can point at other playlists.
 * A master playlist points at variant playlists, and a variant playlist points
 * at segments. If only the top playlist is rewritten, the browser follows the
 * variant playlist back to the media origin and the rest of the stream leaves
 * this server.
 *
 * So every playlist that passes through this server is rewritten, wherever it
 * appears in the tree, and every URI inside it points back here.
 */

import { rewritePlaylist } from './hls';
import { resilientFetch, UpstreamError } from '@/server/fetch-resilient';
import { increment, log } from '@/server/observability';

export const PLAYLIST_CONTENT_TYPE = 'application/vnd.apple.mpegurl';

/** The URL of a segment (or nested playlist) as this server serves it. */
export function segmentProxyUrl(sourceId: string, absoluteUrl: string): string {
  const encoded = Buffer.from(absoluteUrl, 'utf8').toString('base64url');
  return `/api/stream/${encodeURIComponent(sourceId)}/segment?u=${encodeURIComponent(encoded)}`;
}

/**
 * Point every URI in a playlist back at this server.
 *
 * `baseUrl` is the playlist's *own* URL, because relative references inside a
 * playlist are resolved against the playlist, not against the master.
 */
export function rewritePlaylistForProxy(
  playlist: string,
  baseUrl: string,
  sourceId: string,
): string {
  return rewritePlaylist(playlist, {
    baseUrl,
    rewrite: (absolute) => segmentProxyUrl(sourceId, absolute),
  });
}

/** Does this response hold a playlist rather than media bytes? */
export function looksLikePlaylist(contentType: string | null, firstBytes: string): boolean {
  if (contentType && /mpegurl|m3u8/i.test(contentType)) return true;
  return firstBytes.trimStart().startsWith('#EXTM3U');
}

/**
 * Build the response for a playlist: every URI points back at this server.
 */
export function playlistResponse(
  playlist: string,
  baseUrl: string,
  sourceId: string,
): Response {
  const rewritten = rewritePlaylistForProxy(playlist, baseUrl, sourceId);
  increment('media_playlists_proxied_total', { sourceId });
  return new Response(rewritten, {
    status: 200,
    headers: {
      'Content-Type': PLAYLIST_CONTENT_TYPE,
      // Playlists change as the origin re-encodes them; a short private cache
      // keeps a rewatch from re-fetching the manifest on every seek.
      'Cache-Control': 'private, max-age=30',
      Vary: 'Accept-Encoding',
    },
  });
}

/**
 * Fetch a playlist and hand back a rewritten one.
 */
export async function proxyPlaylist(
  playlistUrl: string,
  sourceId: string,
  options: { label?: string } = {},
): Promise<Response> {
  const label = options.label ?? 'hls-playlist';

  let upstream: Response;
  try {
    upstream = await resilientFetch(playlistUrl, {
      label,
      timeoutMs: 10_000,
      retries: 1,
      init: { headers: { accept: `${PLAYLIST_CONTENT_TYPE}, text/plain, */*` } },
    });
  } catch (error) {
    const status = error instanceof UpstreamError ? error.status : 502;
    log('error', 'media.playlist_failed', { sourceId, message: (error as Error).message });
    return Response.json(
      { error: 'The media origin could not be reached.' },
      { status: status >= 500 ? 502 : status, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!upstream.ok) {
    await upstream.body?.cancel().catch(() => undefined);
    log('error', 'media.playlist_failed', { sourceId, status: upstream.status });
    return Response.json(
      { error: `The media origin answered ${upstream.status}.` },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const playlist = await upstream.text();
  return playlistResponse(playlist, playlistUrl, sourceId);
}

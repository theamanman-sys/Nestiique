import 'server-only';

/**
 * HLS playlist handling.
 *
 * When the server proxies an HLS stream it has to rewrite the playlist: the
 * segment URIs inside it point at the origin, which the browser may not be
 * allowed to fetch (no CORS headers) and which the operator may not want
 * exposed. Rewriting them to point back at this server keeps playback on one
 * origin and lets the proxy add range support and caching.
 *
 * The rewriting follows the parts of RFC 8216 that carry a URI:
 *
 *  - bare URI lines (a segment or a variant playlist);
 *  - `EXT-X-MAP` (initialisation segment);
 *  - `EXT-X-KEY` (encryption key);
 *  - `EXT-X-MEDIA` (alternate renditions, including subtitles).
 */

export interface RewriteOptions {
  /** Absolute URL the playlist was fetched from. Relative URIs resolve against it. */
  baseUrl: string;
  /** Maps an absolute URL to the URL the client should request instead. */
  rewrite: (absoluteUrl: string) => string;
}

/** Resolve a possibly relative URI against the playlist's own URL. */
export function resolveUrl(baseUrl: string, reference: string): string {
  try {
    return new URL(reference, baseUrl).toString();
  } catch {
    return reference;
  }
}

function rewriteUriAttributes(line: string, options: RewriteOptions): string {
  // Rewrites URI="..." inside a tag line, wherever it appears.
  return line.replace(/URI="([^"]*)"/g, (match, value: string) => {
    if (!value || value.startsWith('data:')) return match;
    const absolute = resolveUrl(options.baseUrl, value);
    return `URI="${options.rewrite(absolute)}"`;
  });
}

/** Rewrite every URI in a playlist so the client fetches them from this server. */
export function rewritePlaylist(playlist: string, options: RewriteOptions): string {
  return playlist
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return rewriteUriAttributes(line, options);
      }
      const absolute = resolveUrl(options.baseUrl, trimmed);
      return options.rewrite(absolute);
    })
    .join('\n');
}

/** True when the playlist is a master playlist (it lists variant streams). */
export function isMasterPlaylist(playlist: string): boolean {
  return playlist.includes('#EXT-X-STREAM-INF');
}

/** True when the playlist is a media playlist (it lists segments). */
export function isMediaPlaylist(playlist: string): boolean {
  return playlist.includes('#EXTINF');
}

import { getActiveViewer } from '@/server/auth';
import { mediaSourceById, resolveMediaUrl } from '@/server/media/manifest';
import { proxyPlaylist } from '@/server/media/proxy-playlist';
import { proxyMedia } from '@/server/stream';
import { increment } from '@/server/observability';

/**
 * The streaming origin.
 *
 * Playback goes through this server instead of straight to the media host:
 *
 *  - progressive files are streamed with full `Range` support, so the player
 *    can seek and a shared cache can store byte ranges;
 *  - HLS playlists are rewritten so their segments come back through this
 *    server as well, which means the browser only ever talks to one origin;
 *  - the URL of the real origin never reaches the client.
 *
 * Two rules keep it honest: a signed-in profile is required, and the target is
 * always resolved from the media manifest — a client can never name a URL for
 * the server to fetch.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface RouteContext {
  params: Promise<{ id: string }>;
}

function notFound(message: string): Response {
  return Response.json(
    { error: message },
    { status: 404, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const viewer = await getActiveViewer();
  if (!viewer) {
    return Response.json(
      { error: 'Sign in and pick a profile to start streaming.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const { id } = await context.params;
  const source = await mediaSourceById(id);
  if (!source) return notFound('Unknown media source.');

  const url = new URL(request.url);
  const renditionId = url.searchParams.get('rendition');
  const rendition = renditionId
    ? source.renditions.find((item) => item.id === renditionId)
    : undefined;
  if (renditionId && !rendition) return notFound('Unknown rendition for this source.');

  // A site-relative URL points at this deployment's own media, so it is
  // resolved against the origin the request came in on.
  const origin = url.origin;

  if (source.container === 'dash') {
    return Response.json(
      {
        error:
          'This source is MPEG-DASH. The server proxies HLS and progressive files; add an HLS rendition or a DASH-capable player.',
      },
      { status: 415, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (source.container === 'hls') {
    return proxyPlaylist(resolveMediaUrl(source.url, origin), source.id, {
      label: `${source.id}:playlist`,
    });
  }

  const target = resolveMediaUrl(rendition?.url ?? source.url, origin);
  increment('media_requests_total', { container: source.container });
  return proxyMedia(request, target, {
    mimeType: rendition?.mimeType ?? source.mimeType,
    fileName: fileNameFor(rendition?.label ?? source.label, rendition?.mimeType ?? source.mimeType),
    label: source.id,
  });
}

export async function HEAD(request: Request, context: RouteContext): Promise<Response> {
  return GET(request, context);
}

/** A download name that matches the label, without guessing the extension. */
function fileNameFor(label: string, mimeType: string): string {
  const extension = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('webm') ? 'webm' : 'bin';
  const safe = label
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `${safe || 'video'}.${extension}`;
}

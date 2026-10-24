import { getActiveViewer } from '@/server/auth';
import { isAllowedMediaUrl, mediaSourceById } from '@/server/media/manifest';
import { looksLikePlaylist, playlistResponse } from '@/server/media/proxy-playlist';
import { fetchUpstream, peekBody, respondWithUpstream } from '@/server/stream';
import { increment } from '@/server/observability';

/**
 * A single HLS segment, fetched on behalf of a manifest source.
 *
 * The segment URL arrives base64-encoded from the rewritten playlist. It is
 * only fetched when its origin is one the manifest already allows — otherwise
 * this endpoint would be an open proxy for the whole internet.
 *
 * A master playlist points at *variant* playlists, which point at segments.
 * A variant playlist that arrives here is rewritten like any other playlist,
 * so the whole tree of the stream stays on this server instead of jumping back
 * to the media origin halfway through.
 *
 * Media bytes are streamed straight through. A slow origin must not make this
 * server hold a whole segment in memory, and the player must see the first
 * bytes as soon as they arrive.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface RouteContext {
  params: Promise<{ id: string }>;
}

function refuse(message: string, status = 403): Response {
  return Response.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

function decodeTarget(value: string | null): string | null {
  if (!value) return null;
  try {
    const decoded = Buffer.from(value, 'base64url').toString('utf8');
    return decoded || null;
  } catch {
    return null;
  }
}

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  const viewer = await getActiveViewer();
  if (!viewer) return refuse('Sign in and pick a profile to start streaming.', 401);

  const { id } = await context.params;
  const source = await mediaSourceById(id);
  if (!source) return refuse('Unknown media source.', 404);

  const url = new URL(request.url);
  const target = decodeTarget(url.searchParams.get('u'));
  if (!target) return refuse('That segment request is not readable.', 400);

  if (!isAllowedMediaUrl(source, target)) {
    increment('media_segment_refusals_total', { sourceId: id });
    return refuse('That segment is not part of this source.');
  }

  const handle = await fetchUpstream(request, target, { label: `${id}:segment` });
  if (!handle) {
    return refuse('The media origin could not be reached.', 502);
  }

  const upstream = handle.response;
  const contentType = upstream.headers.get('content-type');

  // A byte range is forwarded to the origin, so the body is left alone: the
  // origin answers the range itself.
  const wantsRange = Boolean(request.headers.get('range'));

  let head = '';
  let body: ReadableStream<Uint8Array> | null = null;

  if (!wantsRange) {
    const peeked = await peekBody(upstream);
    head = peeked.head;
    body = peeked.body;
  }

  if (looksLikePlaylist(contentType, head)) {
    // A variant playlist inside a master playlist. It is rewritten here so the
    // rest of the stream stays on this server.
    increment('media_requests_total', { container: 'playlist' });
    const playlist = await new Response(body ?? upstream.body).text();
    return playlistResponse(playlist, target, id);
  }

  increment('media_requests_total', { container: 'segment' });
  return respondWithUpstream(
    request,
    upstream,
    { mimeType: 'video/mp2t', cacheSeconds: 3600, label: `${id}:segment` },
    body,
  );
}

export async function HEAD(request: Request, context: RouteContext): Promise<Response> {
  return GET(request, context);
}

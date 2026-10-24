import { searchCatalog } from '@/server/catalog';
import { handleRouteError } from '@/server/http';
import { jsonCacheable } from '@/server/http-cache';
import { parseLimitParam, parsePageParam } from '@/server/params';

/** Lightweight suggestions for the header/sidebar search field. */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') ?? '').trim();
    if (q.length < 2) {
      return jsonCacheable(request, { results: [] }, { maxAge: 10, sMaxAge: 10 });
    }

    const limit = parseLimitParam(url.searchParams.get('limit'), 6);
    const results = await searchCatalog({
      q,
      media: 'all',
      page: parsePageParam(url.searchParams.get('page')),
    });

    // Suggestions are the same for every viewer, so they may sit in a shared
    // cache — but only briefly, because the list changes as the catalogue does.
    return jsonCacheable(
      request,
      {
        results: results.titles.items.slice(0, limit).map((title) => ({
          id: title.id,
          title: title.title,
          kind: title.kind,
          year: title.year,
          posterUrl: title.posterUrl,
          genres: title.genres,
        })),
      },
      { maxAge: 10, sMaxAge: 15, staleWhileRevalidate: 60 },
    );
  } catch (error) {
    return handleRouteError(error, 'search suggestions');
  }
}

import { z } from 'zod';
import { discover } from '@/server/catalog';
import { apiError, handleRouteError } from '@/server/http';
import { jsonCacheable } from '@/server/http-cache';
import { parseIntParam } from '@/server/params';

/**
 * Paginated catalog discovery.
 *
 * Read-only and cacheable: `?page=` walks the provider page by page and the
 * response carries an opaque cursor so the client never has to know how many
 * pages exist.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = z
      .object({
        media: z.enum(['all', 'movie', 'tv', 'anime', 'kids', 'documentary']).default('all'),
        genre: z.string().max(60).optional(),
        genres: z.string().max(300).optional(),
        year: z.coerce.number().int().min(1880).max(2200).optional(),
        yearGte: z.coerce.number().int().min(1880).max(2200).optional(),
        yearLte: z.coerce.number().int().min(1880).max(2200).optional(),
        language: z.string().max(10).optional(),
        region: z.string().max(10).optional(),
        minRating: z.coerce.number().min(0).max(10).optional(),
        sort: z.enum(['popularity', 'rating', 'release_date', 'title', 'revenue']).default('popularity'),
        category: z
          .enum([
            'movie',
            'series',
            'anime',
            'animation-movie',
            'animation-series',
            'reality',
            'miniseries',
            'kdrama',
            'international',
            'standup',
            'documentary',
            'kids',
            'coming-soon',
          ])
          .optional(),
        page: z.coerce.number().int().min(1).max(500).default(1),
      })
      .parse(Object.fromEntries(url.searchParams.entries()));

    const page = await discover({
      media: query.media,
      sort: query.sort,
      page: query.page,
      ...(query.genre ? { genreId: query.genre } : {}),
      ...(query.genres ? { withGenres: query.genres } : {}),
      ...(query.year ? { year: query.year } : {}),
      ...(query.yearGte ? { yearGte: query.yearGte } : {}),
      ...(query.yearLte ? { yearLte: query.yearLte } : {}),
      ...(query.language ? { language: query.language } : {}),
      ...(query.region ? { region: query.region } : {}),
      ...(query.minRating ? { minRating: query.minRating } : {}),
      ...(query.category ? { category: query.category } : {}),
    });

    void parseIntParam(url.searchParams.get('page'));
    // The catalogue is the same for every viewer, so a shared cache may keep
    // it: `ETag` turns a repeat request into a cheap 304.
    return jsonCacheable(request, { ...page }, {
      maxAge: 30,
      sMaxAge: 60,
      staleWhileRevalidate: 300,
    });
  } catch (error) {
    if (error instanceof z.ZodError) return apiError('Those filter values are not valid.', 422);
    return handleRouteError(error, 'catalog discover');
  }
}
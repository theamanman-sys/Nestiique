import { z } from 'zod';
import { searchCatalog } from '@/server/catalog';
import { apiError, handleRouteError } from '@/server/http';
import { jsonCacheable } from '@/server/http-cache';

/** Full-text search across the connected catalog. */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = z
      .object({
        q: z.string().trim().min(1).max(120),
        media: z.enum(['all', 'movie', 'tv', 'anime', 'kids', 'documentary']).default('all'),
        year: z.coerce.number().int().min(1880).max(2200).optional(),
        language: z.string().max(10).optional(),
        minRating: z.coerce.number().min(0).max(10).optional(),
        page: z.coerce.number().int().min(1).max(200).default(1),
      })
      .parse(Object.fromEntries(url.searchParams.entries()));

    const results = await searchCatalog({
      q: query.q,
      media: query.media,
      page: query.page,
      ...(query.year ? { year: query.year } : {}),
      ...(query.language ? { language: query.language } : {}),
      ...(query.minRating ? { minRating: query.minRating } : {}),
    });

    return jsonCacheable(request, results, {
      maxAge: 15,
      sMaxAge: 30,
      staleWhileRevalidate: 120,
    });
  } catch (error) {
    if (error instanceof z.ZodError) return apiError('That search query is not valid.', 422);
    return handleRouteError(error, 'search');
  }
}
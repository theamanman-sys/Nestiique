import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import { addToWatchlist, removeFromWatchlist } from '@/server/db/repository';
import { apiError, handleRouteError, json } from '@/server/http';

const snapshotSchema = z.object({
  id: z.string().min(1).max(200),
  title: z.string().min(1).max(300),
  kind: z.enum(['movie', 'series']),
  posterUrl: z.string().url().nullable().or(z.literal('')),
  backdropUrl: z.string().url().nullable().or(z.literal('')),
  year: z.number().int().nullable(),
  releaseDate: z.string().max(40).nullable(),
  genres: z.array(z.string().max(60)).max(20),
  runtimeMinutes: z.number().int().nullable(),
  certification: z.string().max(20).nullable(),
  categories: z.array(z.string().max(30)).max(20),
  overview: z.string().max(4000),
});

const bodySchema = z.object({
  titleId: z.string().min(1).max(200),
  snapshot: snapshotSchema.optional(),
});

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in to build a watchlist.', 401);
    const body = bodySchema.parse(await request.json());
    if (!body.snapshot) return apiError('A title snapshot is required.', 422);

    const added = await addToWatchlist(user.profileId, body.titleId, {
      ...body.snapshot,
      posterUrl: body.snapshot.posterUrl || null,
      backdropUrl: body.snapshot.backdropUrl || null,
    });
    return json({ ok: true, added }, { status: added ? 201 : 200 });
  } catch (error) {
    return handleRouteError(error, 'add to watchlist');
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in first.', 401);
    const body = bodySchema.pick({ titleId: true }).parse(await request.json());
    const removed = await removeFromWatchlist(user.profileId, body.titleId);
    return json({ ok: true, removed });
  } catch (error) {
    return handleRouteError(error, 'remove from watchlist');
  }
}
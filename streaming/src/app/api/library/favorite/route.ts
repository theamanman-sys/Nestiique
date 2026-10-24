import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import { toggleFavorite } from '@/server/db/repository';
import { apiError, handleRouteError, json } from '@/server/http';

const bodySchema = z.object({ titleId: z.string().min(1).max(200) });

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in to use favourites.', 401);
    const body = bodySchema.parse(await request.json());
    const added = await toggleFavorite(user.profileId, body.titleId);
    return json({ ok: true, added });
  } catch (error) {
    return handleRouteError(error, 'toggle favourite');
  }
}
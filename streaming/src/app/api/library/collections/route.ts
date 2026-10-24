import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import {
  createCollection,
  deleteCollection,
  listCollections,
  updateCollection,
} from '@/server/db/repository';
import { apiError, handleRouteError, json } from '@/server/http';

const createSchema = z.object({
  name: z.string().trim().min(1, 'Name your collection.').max(60),
  description: z.string().trim().max(240).optional(),
});

const updateSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(240).nullable().optional(),
  titleIds: z.array(z.string().max(200)).max(500).optional(),
});

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in to see your collections.', 401);
    return json({ collections: await listCollections(user.profileId) });
  } catch (error) {
    return handleRouteError(error, 'list collections');
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in first.', 401);
    const body = createSchema.parse(await request.json());
    const collection = await createCollection(user.profileId, {
      name: body.name,
      description: body.description ?? null,
    });
    if (!collection) return apiError('You already have a collection with that name.', 409);
    return json({ collection }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, 'create collection');
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in first.', 401);
    const body = updateSchema.parse(await request.json());
    const collection = await updateCollection(user.profileId, body.id, {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.titleIds !== undefined ? { titleIds: body.titleIds } : {}),
    });
    if (!collection) return apiError('Collection not found.', 404);
    return json({ collection });
  } catch (error) {
    return handleRouteError(error, 'update collection');
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in first.', 401);
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return apiError('Which collection?', 400);
    const removed = await deleteCollection(user.profileId, id);
    if (!removed) return apiError('Collection not found.', 404);
    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error, 'delete collection');
  }
}
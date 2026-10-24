import { z } from 'zod';
import { getAccount } from '@/server/auth';
import { hashSecret } from '@/server/crypto';
import {
  createProfile,
  deleteProfile,
  getProfileForAccount,
  listProfiles,
  updateProfile,
} from '@/server/db/repository';
import { apiError, clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

export const AVATARS = ['cinexa', 'ember', 'azure', 'orchid', 'volt', 'lime', 'coral', 'mono'] as const;

const createSchema = z.object({
  name: z.string().trim().min(1, 'Give the profile a name.').max(40),
  avatarId: z.string().trim().min(1).max(24),
  kind: z.enum(['adult', 'kids']),
  colorSeed: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Pick a colour.'),
  pin: z
    .string()
    .regex(/^\d{4}$/, 'A profile PIN must be exactly 4 digits.')
    .optional()
    .or(z.literal('')),
});

const updateSchema = createSchema
  .partial()
  .extend({
    profileId: z.string().uuid(),
    pin: z.string().regex(/^\d{4}$/).or(z.literal('')).optional(),
  });

export async function GET() {
  try {
    const viewer = await getAccount();
    if (!viewer) return apiError('Sign in to manage profiles.', 401);
    return json({ profiles: await listProfiles(viewer.id) });
  } catch (error) {
    return handleRouteError(error, 'list profiles');
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await getAccount();
    if (!viewer) return apiError('Sign in to manage profiles.', 401);

    const limit = rateLimit(`profile:${clientIp(request.headers)}`, 30, 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = createSchema.parse(await request.json());
    const existing = await listProfiles(viewer.id);
    if (existing.length >= 8) {
      return apiError('An account can hold up to 8 profiles.', 409);
    }
    const nameTaken = existing.some(
      (profile) => profile.name.toLowerCase() === body.name.toLowerCase(),
    );
    if (nameTaken) return apiError('A profile with that name already exists.', 409, { field: 'name' });

    const profile = await createProfile(viewer.id, {
      name: body.name,
      avatarId: body.avatarId,
      kind: body.kind,
      colorSeed: body.colorSeed,
      pinHash: body.pin ? hashSecret(body.pin) : null,
    });
    return json({ profile }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, 'create profile');
  }
}

export async function PATCH(request: Request) {
  try {
    const viewer = await getAccount();
    if (!viewer) return apiError('Sign in to manage profiles.', 401);
    const body = updateSchema.parse(await request.json());

    const owned = await getProfileForAccount(viewer.id, body.profileId);
    if (!owned) return apiError('Profile not found.', 404);

    const profile = await updateProfile(viewer.id, body.profileId, {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.avatarId !== undefined ? { avatarId: body.avatarId } : {}),
      ...(body.kind !== undefined ? { kind: body.kind } : {}),
      ...(body.colorSeed !== undefined ? { colorSeed: body.colorSeed } : {}),
      ...(body.pin !== undefined ? { pinHash: body.pin ? hashSecret(body.pin) : null } : {}),
    });
    return json({ profile });
  } catch (error) {
    return handleRouteError(error, 'update profile');
  }
}

export async function DELETE(request: Request) {
  try {
    const viewer = await getAccount();
    if (!viewer) return apiError('Sign in to manage profiles.', 401);
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return apiError('Which profile?', 400);
    const removed = await deleteProfile(viewer.id, id);
    if (!removed) return apiError('That profile could not be removed.', 409);
    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error, 'delete profile');
  }
}
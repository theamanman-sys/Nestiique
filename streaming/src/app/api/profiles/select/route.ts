import { z } from 'zod';
import { getAccount, selectProfile } from '@/server/auth';
import { verifySecret } from '@/server/crypto';
import { getProfileForAccount } from '@/server/db/repository';
import { apiError, clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

const schema = z.object({
  profileId: z.string().uuid(),
  pin: z.string().regex(/^\d{4}$/).optional(),
});

export async function POST(request: Request) {
  try {
    const viewer = await getAccount();
    if (!viewer) return apiError('Sign in first.', 401);

    const limit = rateLimit(`pin:${clientIp(request.headers)}`, 20, 5 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = schema.parse(await request.json());
    const profile = await getProfileForAccount(viewer.id, body.profileId);
    if (!profile) return apiError('Profile not found.', 404);

    if (profile.pinHash) {
      const ok = verifySecret(body.pin ?? '', profile.pinHash);
      if (!ok) return apiError('That PIN is not right.', 403, { needsPin: true });
    }

    await selectProfile(profile.id);
    return json({ ok: true, profileId: profile.id });
  } catch (error) {
    return handleRouteError(error, 'select profile');
  }
}
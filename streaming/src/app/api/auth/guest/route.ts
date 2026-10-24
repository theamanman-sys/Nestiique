import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import { signIn } from '@/server/auth';
import { createAccount, findAccountByEmail } from '@/server/db/repository';
import { apiError, clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

/**
 * Guest sign-in.
 *
 * Creates a local account with a random, unguessable email and **no password**,
 * so it can only ever be used from the browser session that created it. It is
 * labelled a guest everywhere in the UI, is excluded from the "is this a demo
 * account" warning, and can be deleted like any other account.
 */

const schema = z.object({
  name: z.string().trim().min(1, 'Pick a name.').max(40).optional(),
});

export async function POST(request: Request) {
  try {
    const ip = clientIp(request.headers);
    const limit = rateLimit(`guest:${ip}`, 5, 60 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = schema.parse(await request.json().catch(() => ({})));
    const token = randomBytes(12).toString('base64url');

    let email = `guest-${token}@guest.local`;
    // Effectively impossible, but never fail on a collision.
    let attempts = 0;
    while ((await findAccountByEmail(email)) && attempts < 5) {
      attempts += 1;
      email = `guest-${randomBytes(12).toString('base64url')}@guest.local`;
    }

    const { account, profile } = await createAccount({
      email,
      passwordHash: randomBytes(24).toString('base64url'),
      name: body.name ?? 'Guest',
      isGuest: true,
    });

    await signIn({
      accountId: account.id,
      profileId: profile.id,
      userAgent: request.headers.get('user-agent'),
    });

    return json(
      {
        ok: true,
        guest: true,
        profileId: profile.id,
        notice:
          'Guest accounts live only inside this deployment. Nothing is sent anywhere, and you can delete the account at any time from Settings › Privacy.',
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof z.ZodError) return apiError('Pick a name up to 40 characters.', 422);
    return handleRouteError(error, 'guest sign-in');
  }
}

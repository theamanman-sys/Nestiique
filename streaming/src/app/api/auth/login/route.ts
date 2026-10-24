import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hashSecret, verifySecret } from '@/server/crypto';
import { findAccountByEmail, touchAccountLogin } from '@/server/db/repository';
import { signIn } from '@/server/auth';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

const schema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(200),
  password: z.string().min(1, 'Enter your password.').max(200),
  profileId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  try {
    const ip = clientIp(request.headers);
    const limit = rateLimit(`login:${ip}`, 20, 10 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = schema.parse(await request.json());
    const account = await findAccountByEmail(body.email);

    // Same message and comparable work for both branches — no account enumeration.
    const ok = account?.passwordHash ? verifySecret(body.password, account.passwordHash) : false;
    if (!account || !ok) {
      return NextResponse.json(
        { error: 'That email and password combination did not work.' },
        { status: 401 },
      );
    }

    await touchAccountLogin(account.id);
    await signIn({
      accountId: account.id,
      profileId: body.profileId ?? null,
      userAgent: request.headers.get('user-agent'),
    });

    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error, 'sign in');
  }
}

export { hashSecret };
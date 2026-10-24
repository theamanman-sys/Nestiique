import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hashSecret } from '@/server/crypto';
import { createAccount, findAccountByEmail, listProfiles } from '@/server/db/repository';
import { signIn } from '@/server/auth';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

const schema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(200),
  password: z
    .string()
    .min(8, 'Use at least 8 characters.')
    .max(200)
    .regex(/[a-zA-Z]/, 'Include at least one letter.')
    .regex(/[0-9]/, 'Include at least one number.'),
  name: z.string().trim().min(1, 'Tell us what to call you.').max(40),
});

export async function POST(request: Request) {
  try {
    const ip = clientIp(request.headers);
    const limit = rateLimit(`register:${ip}`, 5, 60 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = schema.parse(await request.json());
    const existing = await findAccountByEmail(body.email);
    if (existing) {
      return NextResponse.json(
        { error: 'An account with that email already exists.', field: 'email' },
        { status: 409 },
      );
    }

    const { account, profile } = await createAccount({
      email: body.email,
      passwordHash: hashSecret(body.password),
      name: body.name,
    });
    const profiles = await listProfiles(account.id);
    void profiles;

    await signIn({
      accountId: account.id,
      profileId: profile.id,
      userAgent: request.headers.get('user-agent'),
    });

    return json({ ok: true }, { status: 201 });
  } catch (error) {
    return handleRouteError(error, 'register');
  }
}
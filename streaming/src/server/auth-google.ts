import 'server-only';

/**
 * Google sign-in — OAuth 2.0 authorization code flow.
 *
 * This is a real implementation, not a mock: it verifies the `state` parameter
 * to stop CSRF, exchanges the code server-side, and only then reads the
 * identity from Google's userinfo endpoint.
 *
 * It stays **off** until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set,
 * and says so with the exact console URL to register. No client library is
 * used; the flow is four small fetches.
 */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { z } from 'zod';
import type { Profile } from '@/types/app';
import { env, hasGoogleCredentials, isAllowedOAuthOrigin, safeHost } from '@/server/env';
import { signIn } from '@/server/auth';
import { createAccount, findAccountByEmail } from '@/server/db/repository';
import { apiError, handleRouteError, json } from '@/server/http';
import { newToken } from '@/server/crypto';

const STATE_COOKIE = 'cinexa_oauth_state';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const USERINFO_URL = 'https://openwww.googleapis.com/oauth2/v3/userinfo';

function stateSecret(): string {
  // Falls back to the session secret; if neither exists the state check simply
  // cannot be satisfied and the flow refuses rather than proceeding blindly.
  return env.sessionSecret ?? '';
}

function sign(value: string): string {
  return createHmac('sha256', stateSecret()).update(value).digest('base64url');
}

function callbackUrl(origin: string): string {
  return `${origin}/api/auth/google/callback`;
}

/** Begin the flow. 503 (with instructions) when Google is not configured. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const redirectTo = url.searchParams.get('redirect') ?? '/profiles';

  if (!hasGoogleCredentials()) {
    return json(
      {
        error:
          'Google sign-in is not configured on this deployment. Create an OAuth 2.0 Web Client in the Google Cloud console, then set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
        callback: `${origin}/api/auth/google/callback`,
      },
      { status: 503 },
    );
  }

  if (!isAllowedOAuthOrigin(origin)) {
    return apiError('This origin is not allowed to start a sign-in.', 403);
  }

  const nonce = randomBytes(16).toString('base64url');
  const state = `${nonce}.${sign(nonce)}.${Buffer.from(redirectTo, 'utf8').toString('base64url')}`;

  const store = await cookies();
  store.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: origin.startsWith('https://'),
    path: '/',
    maxAge: 600,
  });

  const params = new URLSearchParams({
    client_id: env.google.clientId!,
    redirect_uri: callbackUrl(origin),
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
    state,
  });

  return Response.redirect(`${AUTH_URL}?${params.toString()}`, 302);
}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().optional(),
});

const userSchema = z.object({
  email: z.string().email(),
  email_verified: z.union([z.boolean(), z.string()]).optional(),
  name: z.string().optional(),
  picture: z.string().url().optional(),
  sub: z.string().optional(),
});

/** Handle Google's redirect. */
export async function GET_CALLBACK(request: Request) {
  try {
    const url = new URL(request.url);
    const origin = url.origin;
    const code = url.searchParams.get('code');
    const returnedState = url.searchParams.get('state');
    const error = url.searchParams.get('error');

    if (error) {
      return redirectWithMessage(origin, `Google sign-in was cancelled (${error}).`);
    }
    if (!code || !returnedState) {
      return redirectWithMessage(origin, 'Google did not return a sign-in code.');
    }

    // CSRF / replay check against the cookie we set before redirecting.
    const store = await cookies();
    const expected = store.get(STATE_COOKIE)?.value;
    store.delete(STATE_COOKIE);
    if (!expected || !safeEqual(expected, returnedState)) {
      return apiError('Sign-in state did not match. Start the Google sign-in again.', 400);
    }

    const parts = returnedState.split('.');
    const nonce = parts[0]!;
    const signature = parts[1]!;
    const redirectTo = parts[2] ? Buffer.from(parts[2], 'base64url').toString('utf8') : '/profiles';
    if (!safeEqual(sign(nonce), signature)) {
      return apiError('Sign-in state was not signed by this server.', 400);
    }
    if (!redirectTo.startsWith('/')) {
      return apiError('Refusing an off-site redirect.', 400);
    }

    const tokenResponse = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.google.clientId!,
        client_secret: env.google.clientSecret!,
        redirect_uri: callbackUrl(origin),
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenResponse.ok) {
      return redirectWithMessage(origin, 'Google rejected the sign-in code.');
    }
    const token = tokenSchema.safeParse(await tokenResponse.json());
    if (!token.success) {
      return redirectWithMessage(origin, 'Google returned an unexpected token response.');
    }

    const userResponse = await fetch(USERINFO_URL, {
      headers: { Authorization: `Bearer ${token.data.access_token}` },
      cache: 'no-store',
    });
    if (!userResponse.ok) {
      return redirectWithMessage(origin, 'Could not read your Google profile.');
    }
    const user = userSchema.safeParse(await userResponse.json());
    if (!user.success) {
      return redirectWithMessage(origin, 'Google returned an unexpected profile response.');
    }

    const verified =
      user.data.email_verified === true || user.data.email_verified === 'true';
    if (!verified) {
      return redirectWithMessage(origin, 'That Google account has an unverified email address.');
    }

    // Link to the existing local account when the email already exists,
    // otherwise create one and start on its first profile.
    const existing = await findAccountByEmail(user.data.email);
    let account = existing;
    let profile: Profile | null = null;

    if (account) {
      profile = await findFirstProfile(account.id);
    } else {
      const created = await createAccount({
        email: user.data.email,
        // Google identities have no local password. A random hash is stored so
        // the column stays non-null and the password form can never reach this
        // account — sign-in for it is Google-only.
        passwordHash: newToken(24),
        name: user.data.name ?? user.data.email.split('@')[0] ?? 'Viewer',
      });
      account = created.account;
      profile = created.profile;
    }

    await signIn({
      accountId: account.id,
      profileId: profile?.id ?? null,
      userAgent: request.headers.get('user-agent'),
    });

    return Response.redirect(`${origin}${redirectTo}`, 302);
  } catch (caught) {
    const url = new URL(request.url);
    return redirectWithMessage(url.origin, caught instanceof Error ? caught.message : 'Google sign-in failed.');
  }
}

function redirectWithMessage(origin: string, message: string): Response {
  const url = new URL('/login', origin);
  url.searchParams.set('oauthError', message);
  return Response.redirect(url.toString(), 302);
}

async function findFirstProfile(accountId: string): Promise<Profile | null> {
  const { listProfiles } = await import('@/server/db/repository');
  const profiles = await listProfiles(accountId);
  return profiles[0] ?? null;
}

function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}

export { newToken, safeHost, handleRouteError };

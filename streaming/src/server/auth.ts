import 'server-only';

/**
 * Session authentication.
 *
 * What this IS: a real, server-verified session system. Passwords are hashed
 * with scrypt, sessions are opaque random tokens stored as SHA-256 hashes, the
 * cookie is HttpOnly + SameSite=Lax + Secure in production, and every protected
 * route re-checks the session on the server.
 *
 * What this IS NOT: a federated identity provider. There is no email
 * verification, password reset, MFA or OAuth here. `docs/AUTHENTICATION.md`
 * documents how to replace this module with Clerk / Auth.js / Supabase Auth.
 */

import { cookies } from 'next/headers';
import { cache } from 'react';
import type { Account, Profile, SessionUser } from '@/types/app';
import { newToken } from '@/server/crypto';
import {
  cookieContext,
  profileCookieNames,
  sessionCookieNames,
} from '@/server/session-cookie';
import {
  createSession,
  destroySession,
  findAccountById,
  getProfileForAccount,
  resolveSession,
} from '@/server/db/repository';
import { sessionTtlSeconds } from '@/server/db/store';

/**
 * Cookie names.
 *
 * The names depend on how the request arrived: over TLS the cookies carry the
 * `__Host-` prefix (which a browser only accepts for a `Secure`, `Path=/`
 * cookie with no `Domain`), and over plain HTTP they do not — a browser would
 * simply refuse the session otherwise. See `src/server/session-cookie.ts`.
 */

export interface Viewer {
  account: Account;
  profile: Profile | null;
  /** Profile is selected and unlocked. */
  active: boolean;
}

async function readCookies() {
  const store = await cookies();
  return store;
}

/** The session token on this request, whichever cookie name it arrived in. */
async function readSessionToken(): Promise<string | null> {
  const store = await readCookies();
  const context = await cookieContext();
  for (const name of sessionCookieNames(context)) {
    const value = store.get(name)?.value;
    if (value) return value;
  }
  return null;
}

/** The selected profile on this request, whichever cookie name it arrived in. */
async function readProfileId(): Promise<string | null> {
  const store = await readCookies();
  const context = await cookieContext();
  for (const name of profileCookieNames(context)) {
    const value = store.get(name)?.value;
    if (value) return value;
  }
  return null;
}

/** Resolve the current viewer. Memoised per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const token = await readSessionToken();
  if (!token) return null;
  const account = await resolveSession(token);
  if (!account) return null;
  const profileId = await readProfileId();
  const profile = profileId ? await getProfileForAccount(account.id, profileId) : null;
  return { account, profile, active: Boolean(profile) };
});

/**
 * Viewer guaranteed to have an active profile. Returns null otherwise.
 *
 * The narrowed return type is the point: every caller has a profile, so no
 * route has to re-check `viewer.profile` before using its id.
 */
export async function getActiveViewer(): Promise<(Viewer & { profile: Profile; active: true }) | null> {
  const viewer = await getViewer();
  if (!viewer || !viewer.active || !viewer.profile) return null;
  return viewer as Viewer & { profile: Profile; active: true };
}

/**
 * Viewer guaranteed to hold the `admin` role.
 *
 * Every admin page and API route calls this. It resolves the role from the
 * server-side account record, never from a header, query string or cookie the
 * browser could edit.
 */
export async function getAdminViewer(): Promise<(Viewer & { profile: Profile; active: true }) | null> {
  const viewer = await getActiveViewer();
  if (!viewer || viewer.account.role !== 'admin') return null;
  return viewer;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const viewer = await getActiveViewer();
  if (!viewer || !viewer.profile) return null;
  return {
    accountId: viewer.account.id,
    email: viewer.account.email,
    profileId: viewer.profile.id,
    profileName: viewer.profile.name,
    profileKind: viewer.profile.kind,
  };
}

/** Start a session and mark the chosen profile active. */
export async function signIn(input: {
  accountId: string;
  profileId: string | null;
  userAgent: string | null;
}): Promise<void> {
  const token = newToken();
  await createSession({
    accountId: input.accountId,
    token,
    userAgent: input.userAgent?.slice(0, 200) ?? null,
  });
  const store = await cookies();
  const context = await cookieContext();
  const base = {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: context.secure,
    maxAge: sessionTtlSeconds(),
  };
  store.set(context.sessionName, token, base);
  // A cookie left over from the other protocol would shadow this one.
  for (const name of sessionCookieNames(context)) {
    if (name !== context.sessionName) store.delete(name);
  }
  if (input.profileId) {
    store.set(context.profileName, input.profileId, base);
  }
  for (const name of profileCookieNames(context)) {
    if (name !== context.profileName) store.delete(name);
  }
  if (!input.profileId) store.delete(context.profileName);
}

/** Switch the active profile without rotating the session token. */
export async function selectProfile(profileId: string): Promise<void> {
  const store = await cookies();
  const context = await cookieContext();
  store.set(context.profileName, profileId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: context.secure,
    maxAge: sessionTtlSeconds(),
  });
  for (const name of profileCookieNames(context)) {
    if (name !== context.profileName) store.delete(name);
  }
}

export async function signOut(): Promise<void> {
  const store = await cookies();
  const context = await cookieContext();
  const token = await readSessionToken();
  if (token) await destroySession(token);
  for (const name of sessionCookieNames(context)) store.delete(name);
  for (const name of profileCookieNames(context)) store.delete(name);
}

/** Account owning the current session, whether or not a profile is selected. */
export async function getAccount(): Promise<Account | null> {
  const token = await readSessionToken();
  if (!token) return null;
  return resolveSession(token);
}

export async function getRawSessionToken(): Promise<string | null> {
  return readSessionToken();
}

export async function requireAccountId(): Promise<string | null> {
  const account = await getAccount();
  return account ? account.id : null;
}

export async function getAccountById(id: string): Promise<Account | null> {
  return findAccountById(id);
}
import 'server-only';

/**
 * Session cookies.
 *
 * A session cookie should be as hard to steal as the deployment allows:
 *
 *  - over HTTPS the cookie is marked `Secure` and uses the `__Host-` prefix,
 *    which a browser only accepts for a `Secure`, `Path=/` cookie with no
 *    `Domain`. Another site — or a subdomain that has been taken over — then
 *    cannot write a session cookie for this one;
 *  - over plain HTTP the prefix is dropped, because a browser would refuse a
 *    `Secure` cookie and the visitor could never sign in. That is the honest
 *    trade for a server that has not been put behind TLS yet, and it is why
 *    `docs/SERVER.md` says to terminate TLS in front of this app.
 *
 * The decision is made per request from the forwarding headers, so the same
 * build works behind a TLS-terminating reverse proxy and on a bare LAN
 * address.
 */

import { headers } from 'next/headers';

export interface CookieContext {
  sessionName: string;
  profileName: string;
  /** Should the cookie carry the `Secure` attribute? */
  secure: boolean;
}

const PLAIN_SESSION = 'cinexa_session';
const PLAIN_PROFILE = 'cinexa_profile';
const HOST_SESSION = '__Host-cinexa_session';
const HOST_PROFILE = '__Host-cinexa_profile';

/** Is this request arriving over TLS? */
export async function isSecureRequest(): Promise<boolean> {
  const store = await headers();

  const forwardedProto = store.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0]!.trim().toLowerCase() === 'https';
  }
  const forwardedSsl = store.get('x-forwarded-ssl');
  if (forwardedSsl) return forwardedSsl.trim().toLowerCase() === 'on';
  const forwardedProtocol = store.get('x-forwarded-protocol');
  if (forwardedProtocol) return forwardedProtocol.trim().toLowerCase() === 'https';

  return false;
}

/** The cookie names and flags this request should use. */
export async function cookieContext(): Promise<CookieContext> {
  const secure = await isSecureRequest();
  return {
    sessionName: secure ? HOST_SESSION : PLAIN_SESSION,
    profileName: secure ? HOST_PROFILE : PLAIN_PROFILE,
    secure,
  };
}

/** Every name a session cookie may have, most specific first. */
export function sessionCookieNames(context: CookieContext): string[] {
  return [context.sessionName, PLAIN_SESSION, HOST_SESSION];
}

/** Every name a profile cookie may have, most specific first. */
export function profileCookieNames(context: CookieContext): string[] {
  return [context.profileName, PLAIN_PROFILE, HOST_PROFILE];
}

# Authentication

Cinexa ships a **real but deliberately small** local account system, plus two
optional sign-in paths. This document is explicit about what each one is, because
the difference matters when you deploy it.

---

## What is implemented

| Capability | Status |
| --- | --- |
| Email + password registration | Implemented |
| Password hashing | **scrypt**, N=16384, r=8, p=1, 16-byte random salt, 64-byte output |
| Session tokens | 32 random bytes, base64url, stored **hashed** (SHA-256) |
| Session lifetime | 30 days, server-enforced |
| Cookie flags | `HttpOnly`, `SameSite=Lax`, `Secure` in production, `Path=/` |
| Sign out | Destroys the server session *and* clears both cookies |
| "Continue with Google" | Implemented (OAuth 2.0 authorization-code flow), **off until configured** |
| "Sign in as Guest" | Implemented - local throwaway account, no password |
| Roles | `viewer` and `admin`. Admin-only `/admin` with server-side checks. The seeded demo account is promoted to admin when no admins exist. |
| Rate limiting | In-memory fixed window on login, register, PIN entry, guest creation |
| Account deletion | Deletes the account, profiles and every row scoped to it |

## What is NOT implemented

Do not describe this as production-ready identity. None of the following exist:

- email verification
- password reset / forgot-password flow
- multi-factor authentication
- session revocation UI across devices
- OAuth account *linking* rules beyond "same email"
- audit logging of sign-in events

---

## Why the passwords look like this

`src/server/crypto.ts` stores:

```
scrypt$16384$8$1$<salt-base64url>$<derived-base64url>
```

Parameters are embedded, so they can be raised later without invalidating
existing hashes. Verification uses `timingSafeEqual`, and a failed lookup takes
comparable work to a successful one, so response timing does not reveal whether
an address is registered.

The login route also returns **one** message for "no such account" and "wrong
password", so the form cannot be used to enumerate accounts.

## Why sessions are hashed

Only `SHA-256(token)` is stored. A dump of the database therefore cannot be
replayed as a login. The raw token exists only in the visitor's `HttpOnly`
cookie, which JavaScript cannot read.

---

## Connecting a real identity provider

The application never trusts a client-supplied user id. Every protected route
calls `getActiveViewer()` / `getSessionUser()`, which resolve the account from
the session cookie and then check that the selected profile belongs to it.

To swap in Auth.js, Clerk or Supabase:

1. Add the provider's SDK and keep the `CINEXA_SESSION_SECRET` rotation out of
   it — the provider owns the cookie.
2. Reimplement `src/server/auth.ts`. Everything else imports only these helpers:
   - `getViewer()`
   - `getActiveViewer()`
   - `getSessionUser()`
   - `signIn()`
   - `selectProfile()`
   - `signOut()`
3. Keep the two-cookie split (account session, then profile selection) or
   reproduce its effect: **profiles must be re-validated against the session's
   account on every request**, never accepted from the request body.

`src/server/db/repository.ts` is the only module that touches the `profiles`
table, and every function there takes the profile id it received from the
session.

---

## Google sign-in

Off until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. The button is
rendered disabled with the reason, rather than hidden — a control that silently
does nothing is worse than one that explains itself.

Setup:

1. [Google Cloud console → Credentials](https://console.cloud.google.com/apis/credentials)
2. Create an **OAuth client ID** of type *Web application*.
3. Add the exact redirect URI: `{CINEXA_PUBLIC_URL}/api/auth/google/callback`
4. Put the client id and secret in `.env.local`.

Flow (`src/server/auth-google.ts`), all server-side:

1. `GET /api/auth/google` refuses with `503` and instructions when unconfigured.
2. Otherwise it mints `state = nonce.HMAC(nonce).base64url(redirectTo)` and
   stores it in an `HttpOnly` cookie.
3. Google redirects back to `/api/auth/google/callback`.
4. The callback compares the cookie to the returned `state`, re-verifies the
   HMAC, and rejects any redirect target that is not a same-site path.
5. The code is exchanged for a token **server-side**, and the email is read from
   Google's userinfo endpoint. `email_verified` must be true.
6. The account is linked by email, or created with a random password hash so the
   password form can never reach a Google-only account.

## Guest sign-in

`POST /api/auth/guest` creates a local account with a random
`guest-<random>@guest.local` address and no usable password. Guest accounts:

- are flagged `isGuest` and labelled as such;
- can never sign in through the password form;
- can be deleted from **Settings → Privacy & accessibility → Delete my account**;
- never leave the deployment.

## Rate limiting

Fixed windows in `src/server/http.ts`, keyed by IP: login 20 / 10 min, register
5 / hour, profile PIN 20 / 5 min, guest 5 / hour, progress 240 / min, assistant
30 / min.

These are **in-memory and per-process**, which is correct for one instance and
insufficient for several. `db/schema.sql` ships a `rate_limit_buckets` table so a
shared limiter can replace it. Set `CINEXA_TRUST_PROXY=true` only when a proxy
you control sets `X-Forwarded-For`, otherwise the limiter is trivially spoofed.

## Deployment checklist

- [ ] `CINEXA_SESSION_SECRET` set to a fresh 48-byte random value
- [ ] `CINEXA_PUBLIC_URL` set to the real https origin
- [ ] serving over HTTPS (session cookies are `Secure` in production)
- [ ] `CINEXA_TRUST_PROXY` matching your actual topology
- [ ] database moved from the JSON store to PostgreSQL (`db/schema.sql`)
- [ ] rate limiting moved to a shared backend
- [ ] email verification and password reset added, or the absence documented

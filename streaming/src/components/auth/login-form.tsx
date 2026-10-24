'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { cn } from '@/lib/cn';
import { brand } from '@/config/brand';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/controls';
import { IconLock, IconUser } from '@/components/ui/icon';
import { BrandLogo } from '@/components/brand-logo';
import { DevelopmentBanner } from '@/components/shell/development-banner';

/** Google's "G" mark, drawn inline so no third-party asset is fetched. */
function GoogleGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path
        fill="#EA4335"
        d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2.5 24 .5 14.6.5 6.5 5.9 2.6 13.7l7.8 6.1C12.3 14 17.6 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.5 24.5c0-1.6-.1-2.8-.4-4.1H24v8.1h12.7c-.3 2.1-1.6 5.2-4.6 7.3l7.6 5.9c4.4-4.1 6.8-10.1 6.8-17.2z"
      />
      <path
        fill="#FBBC05"
        d="M10.4 28.2c-.5-1.4-.8-2.9-.8-4.4s.3-3 .8-4.4l-7.8-6.1C.9 16.2 0 19.9 0 23.8s.9 7.6 2.6 10.5l7.8-6.1z"
      />
      <path
        fill="#34A853"
        d="M24 47.5c6.2 0 11.5-2 15.4-5.6l-7.6-5.9c-2 1.4-4.8 2.4-7.8 2.4-6.4 0-11.7-4.5-13.6-10.5l-7.8 6.1C6.5 42.1 14.6 47.5 24 47.5z"
      />
    </svg>
  );
}

export function LoginForm({
  demoEmail,
  demoPassword,
  hasDemoAccount,
  googleConfigured,
  devCatalog = false,
  authenticated,
  oauthError,
}: {
  demoEmail: string;
  demoPassword: string;
  hasDemoAccount: boolean;
  googleConfigured: boolean;
  devCatalog?: boolean;
  authenticated: boolean;
  oauthError: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'signin' | 'register'>(authenticated ? 'signin' : 'signin');
  const [email, setEmail] = useState(authenticated ? '' : hasDemoAccount ? demoEmail : '');
  const [password, setPassword] = useState(authenticated ? '' : hasDemoAccount ? demoPassword : '');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [guestBusy, setGuestBusy] = useState(false);

  const signInAsGuest = async () => {
    setGuestBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? 'Could not start a guest session.');
        return;
      }
      router.push('/profiles');
      router.refresh();
    } catch {
      setError('Network error while starting a guest session.');
    } finally {
      setGuestBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const response = await fetch(mode === 'signin' ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'signin' ? { email, password } : { email, password, name }),
      });
      const body = (await response.json()) as { error?: string; fields?: Record<string, string> };
      if (!response.ok) {
        setError(body.error ?? 'Something went wrong.');
        setFields(body.fields ?? {});
        return;
      }
      router.push('/profiles');
      router.refresh();
    } catch {
      setError('Network error. Check the server is running and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {devCatalog ? (
        <div className="lg:col-span-2">
          <DevelopmentBanner />
        </div>
      ) : null}
      {/* Brand panel */}
      <div className="grain relative hidden overflow-hidden bg-chrome lg:block">
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(90% 70% at 18% 12%, color-mix(in srgb, var(--accent) 38%, transparent), transparent 60%), radial-gradient(70% 60% at 85% 85%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 65%)',
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(115deg, rgba(255,255,255,0.5) 0 1px, transparent 1px 14px)',
          }}
        />
        <div className="relative flex h-full flex-col justify-between p-12">
          <div className="flex items-center gap-3">
            <BrandLogo size={34} priority />
            <span className="text-xl font-bold tracking-[0.2em]">{brand.wordmark}</span>
          </div>
          <div className="max-w-md">
            <h2 className="text-[2.6rem] font-bold leading-[1.08] tracking-tight">
              Endless cinema,
              <br />
              properly organised.
            </h2>
            <p className="mt-4 text-[14px] leading-relaxed text-muted">
              Trending rows, an endlessly browsable catalog, real filters, watchlists, downloads and
              a player that actually plays — no dead buttons, no invented statistics.
            </p>
          </div>
          <p className="text-[12px] text-faint">
            Metadata © their respective providers. Sample trailers are generated in-house.
          </p>
        </div>
      </div>

      {/* Form panel */}
      <div className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <BrandLogo size={28} priority />
            <span className="text-[15px] font-bold tracking-[0.18em]">{brand.wordmark}</span>
          </div>

          <h1 className="text-2xl font-bold tracking-tight">
            {mode === 'signin' ? 'Sign in' : 'Create an account'}
          </h1>
          <p className="mt-1.5 text-[13px] text-muted">
            {mode === 'signin'
              ? 'Use the development account below, or register your own.'
              : 'Accounts are local to this deployment until a real identity provider is connected.'}
          </p>

          {authenticated ? (
            <div className="mt-5 rounded-lg border border-positive/30 bg-positive/10 px-3.5 py-3 text-[12.5px] text-muted">
              You are already signed in.{' '}
              <button
                type="button"
                onClick={() => router.push('/profiles')}
                className="font-semibold text-accent hover:underline"
              >
                Choose a profile
              </button>
              .
            </div>
          ) : null}

          {oauthError ? (
            <p
              role="alert"
              className="mt-5 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-3 text-[12.5px] text-muted"
            >
              {oauthError}
            </p>
          ) : null}

          {!authenticated ? (
            <>
              <div className="my-5 flex items-center gap-3">
                <span className="h-px flex-1 bg-line" />
                <span className="text-[11px] uppercase tracking-[0.16em] text-faint">or</span>
                <span className="h-px flex-1 bg-line" />
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {/* A real link, because this leaves the site for Google's consent
                    screen — client-side routing cannot do that. */}
                <a
                  href={googleConfigured ? '/api/auth/google?redirect=/profiles' : undefined}
                  aria-disabled={!googleConfigured}
                  title={
                    googleConfigured
                      ? 'Sign in with your Google account'
                      : 'Google sign-in is not configured on this deployment'
                  }
                  className={cn(
                    'inline-flex h-12 w-full select-none items-center justify-center gap-2.5 rounded-lg border text-[15px] font-medium tracking-tight transition-colors',
                    googleConfigured
                      ? 'border-line-strong bg-elevated hover:border-fg/40 hover:bg-elevated/80'
                      : 'pointer-events-none border-line bg-elevated/40 opacity-45',
                  )}
                >
                  <GoogleGlyph />
                  Continue with Google
                </a>
                <Button
                  variant="secondary"
                  size="lg"
                  loading={guestBusy}
                  onClick={() => void signInAsGuest()}
                  className="w-full"
                >
                  <IconUser size={17} />
                  Sign in as Guest
                </Button>
              </div>

              <p className="mt-3 text-[11.5px] leading-relaxed text-faint">
                {googleConfigured
                  ? 'Google sign-in uses a real OAuth 2.0 authorization-code flow; the exchange happens on the server.'
                  : 'Google sign-in is switched off on this deployment because GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set.'}{' '}
                Guest creates a throwaway local account with no password, stored only here, and
                deletable from Settings › Privacy.
              </p>
            </>
          ) : null}

          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === 'register' ? (
              <Field label="Your name" htmlFor="name" hint="Shown on your profile">
                <Input
                  id="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Alex"
                  autoComplete="name"
                  required
                />
                {fields.name ? <FieldError>{fields.name}</FieldError> : null}
              </Field>
            ) : null}

            <Field label="Email" htmlFor="email">
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
              {fields.email ? <FieldError>{fields.email}</FieldError> : null}
            </Field>

            <Field label="Password" htmlFor="password">
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                required
              />
              {fields.password ? <FieldError>{fields.password}</FieldError> : null}
            </Field>

            {error ? (
              <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px] text-danger">
                {error}
              </p>
            ) : null}

            <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          <p className="mt-5 text-[12.5px] text-muted">
            {mode === 'signin' ? 'No account yet?' : 'Already registered?'}{' '}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'register' : 'signin');
                setError(null);
              }}
              className="font-semibold text-accent hover:underline"
            >
              {mode === 'signin' ? 'Create one' : 'Sign in instead'}
            </button>
          </p>

          {hasDemoAccount ? (
            <div className="mt-8 rounded-lg border border-line bg-elevated/50 p-3.5">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-fg">
                <IconLock size={13} className="text-warning" />
                Development account
              </p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
                <dt className="text-faint">Email</dt>
                <dd className="font-mono text-muted">{demoEmail}</dd>
                <dt className="text-faint">Password</dt>
                <dd className="font-mono text-muted">{demoPassword}</dd>
              </dl>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-faint">
                This is a real local account — passwords are hashed with scrypt and sessions are
                server-verified — but it is not a federated identity system. See{' '}
                <code className="rounded bg-black/30 px-1">docs/AUTHENTICATION.md</code> to connect
                Clerk, Auth.js or Supabase.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  return <p className="text-[11.5px] text-danger">{children}</p>;
}
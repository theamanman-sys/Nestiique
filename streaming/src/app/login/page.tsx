import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/login-form';
import { getViewer } from '@/server/auth';
import { environmentReport, hasGoogleCredentials } from '@/server/env';
import { findAccountByEmail } from '@/server/db/repository';
import { DEMO_EMAIL, DEMO_PASSWORD } from '@/server/db/seed';
import type { RawSearchParams } from '@/server/browse';
import { first } from '@/server/browse';

export const metadata: Metadata = { title: 'Sign in' };

export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [viewer, demo, query, report] = await Promise.all([
    getViewer(),
    findAccountByEmail(DEMO_EMAIL),
    searchParams,
    Promise.resolve(environmentReport()),
  ]);

  // Already signed in with a profile: skip straight to the homepage.
  if (viewer?.active) redirect('/home');

  return (
    <LoginForm
      demoEmail={DEMO_EMAIL}
      demoPassword={DEMO_PASSWORD}
      hasDemoAccount={Boolean(demo)}
      googleConfigured={hasGoogleCredentials()}
      devCatalog={report.catalogProvider === 'dev'}
      authenticated={Boolean(viewer)}
      oauthError={first(query.oauthError)}
    />
  );
}
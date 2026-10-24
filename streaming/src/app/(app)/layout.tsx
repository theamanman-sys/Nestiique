import { redirect } from 'next/navigation';
import { getViewer } from '@/server/auth';
import { environmentReport } from '@/server/env';
import { getDeploymentSettings } from '@/server/db/repository';
import { AppShell } from '@/components/shell/app-shell';
import { DevSecretWarning } from '@/components/shell/dev-warning';

/**
 * Guarded application shell.
 *
 * Every page inside this layout re-checks the session on the server before it
 * renders. There is no client-side-only gate anywhere in the product.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [viewer, report] = await Promise.all([getViewer(), Promise.resolve(environmentReport())]);
  if (!viewer) redirect('/login');
  if (!viewer.active || !viewer.profile) redirect('/profiles');

  const isAdmin = viewer.account.role === 'admin';
  const deployment = await getDeploymentSettings();

  return (
    <AppShell
      devCatalog={report.catalogProvider === 'dev'}
      isAdmin={isAdmin}
      announcement={deployment.announcement || null}
      profile={{
        name: viewer.profile.name,
        kind: viewer.profile.kind,
        colorSeed: viewer.profile.colorSeed,
        email: viewer.account.email,
      }}
    >
      <DevSecretWarning />
      {children}
    </AppShell>
  );
}
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getActiveViewer, getAdminViewer } from '@/server/auth';
import { AdminView } from '@/components/admin/admin-view';
import { getDeploymentSettings, listAccounts } from '@/server/db/repository';
import { getCatalogProvider } from '@/server/catalog';
import { environmentReport } from '@/server/env';
import { getMediaManifest } from '@/server/media/manifest';

export const metadata: Metadata = { title: 'Admin' };
export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const viewer = await getActiveViewer();
  if (!viewer?.profile) redirect('/profiles');
  const admin = await getAdminViewer();
  if (!admin) redirect('/home');

  const [deployment, accounts, report] = await Promise.all([
    getDeploymentSettings(),
    listAccounts(),
    Promise.resolve(environmentReport()),
  ]);
  const provider = getCatalogProvider();
  const { manifest } = await getMediaManifest();

  return (
    <AdminView
      viewerEmail={admin.account.email}
      deployment={deployment}
      accounts={accounts.map((account) => ({
        id: account.id,
        email: account.email,
        role: account.role,
        isDemo: account.isDemo,
        isGuest: account.isGuest,
        createdAt: account.createdAt,
      }))}
      catalog={{
        provider: report.catalogProvider,
        providerLabel: provider.label,
        live: provider.isLive,
        manifestSources: manifest.sources.length,
        licensedTitles: new Set(manifest.sources.map((s) => s.titleId)).size,
      }}
    />
  );
}

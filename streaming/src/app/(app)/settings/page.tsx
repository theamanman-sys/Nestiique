import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SettingsView } from '@/components/settings/settings-view';
import { getAccount, getActiveViewer } from '@/server/auth';

export const metadata: Metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const viewer = await getActiveViewer();
  if (!viewer?.profile) redirect('/profiles');
  const account = await getAccount();
  if (!account) redirect('/login');

  return (
    <SettingsView
      profile={{
        id: viewer.profile.id,
        name: viewer.profile.name,
        kind: viewer.profile.kind,
        email: account.email,
      }}
      account={{
        email: account.email,
        isDemo: account.isDemo,
        createdAt: account.createdAt,
      }}
      isDemo={account.isDemo}
    />
  );
}
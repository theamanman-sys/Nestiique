import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { getAccount } from '@/server/auth';
import { listProfiles } from '@/server/db/repository';
import { environmentReport } from '@/server/env';
import { DevelopmentBanner } from '@/components/shell/development-banner';
import { ProfilePicker } from '@/components/profile/profile-picker';

export const metadata: Metadata = { title: 'Choose a profile' };

export default async function ProfilesPage() {
  const [account, report] = await Promise.all([getAccount(), Promise.resolve(environmentReport())]);
  if (!account) redirect('/login');

  const devCatalog = report.catalogProvider === 'dev';
  const profiles = await listProfiles(account.id);
  if (profiles.length === 0) {
    // A brand-new account always gets one profile from the server; this branch
    // only triggers if the database was edited by hand.
    return (
      <ProfilePickerEmpty
        onCreate={async () => {
          'use server';
          const { createProfile } = await import('@/server/db/repository');
          const { hashSecret } = await import('@/server/crypto');
          const { selectProfile } = await import('@/server/auth');
          const profile = await createProfile(account.id, {
            name: 'Viewer',
            avatarId: 'cinexa',
            kind: 'adult',
            colorSeed: '#FF2E4D',
            pinHash: null,
          });
          void hashSecret;
          await selectProfile(profile.id);
          redirect('/home');
        }}
      />
    );
  }

  return (
    <>
      {devCatalog ? <DevelopmentBanner /> : null}
      <ProfilePicker profiles={profiles} email={account.email} isDemoAccount={account.isDemo} />
    </>
  );
}

function ProfilePickerEmpty({ onCreate }: { onCreate: () => Promise<void> }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center">
      <h1 className="text-2xl font-bold tracking-tight">Let&apos;s create your first profile</h1>
      <p className="max-w-sm text-[13.5px] text-muted">
        Profiles keep separate watchlists, downloads and recommendations.
      </p>
      <form action={onCreate}>
        <button
          type="submit"
          className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
        >
          Create my profile
        </button>
      </form>
    </div>
  );
}
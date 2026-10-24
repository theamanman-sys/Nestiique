import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getActiveViewer } from '@/server/auth';
import { listProfiles } from '@/server/db/repository';
import { Badge, InlineNotice } from '@/components/ui/states';
import { Button } from '@/components/ui/button';
import { IconSettings, IconUser } from '@/components/ui/icon';

export const metadata: Metadata = { title: 'Account' };
export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const viewer = await getActiveViewer();
  if (!viewer?.profile) redirect('/profiles');
  const profiles = await listProfiles(viewer.account.id);

  return (
    <div className="px-[var(--pad-x)] pb-20 pt-6">
      <header className="mb-8">
        <h1 className="text-[26px] font-bold tracking-tight md:text-[32px]">Account</h1>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted">
          The account behind every profile on this deployment.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-elevated/30 p-5">
          <h2 className="text-[16px] font-semibold">Identity</h2>
          <dl className="mt-4 space-y-3 text-[13px]">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Email</dt>
              <dd className="font-medium">{viewer.account.email}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Role</dt>
              <dd>
                <Badge tone={viewer.account.role === 'admin' ? 'accent' : 'neutral'}>
                  {viewer.account.role}
                </Badge>
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Member since</dt>
              <dd className="font-medium">
                {new Date(viewer.account.createdAt).toLocaleDateString()}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted">Account type</dt>
              <dd className="font-medium">
                {viewer.account.isDemo ? 'Seeded development account' : 'Self-registered'}
              </dd>
            </div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/settings">
              <Button variant="secondary" size="sm">
                <IconSettings size={14} />
                Account settings
              </Button>
            </Link>
            {viewer.account.role === 'admin' ? (
              <Link href="/admin">
                <Button variant="secondary" size="sm">
                  Admin dashboard
                </Button>
              </Link>
            ) : null}
          </div>
        </section>

        <section className="rounded-xl border border-line bg-elevated/30 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold">Profiles</h2>
              <p className="mt-1 text-[12.5px] text-muted">{profiles.length} on this account</p>
            </div>
            <Link href="/profiles">
              <Button variant="secondary" size="sm">
                <IconUser size={14} />
                Manage
              </Button>
            </Link>
          </div>
          <ul className="mt-4 space-y-2">
            {profiles.map((profile) => (
              <li
                key={profile.id}
                className="flex items-center gap-3 rounded-lg border border-line bg-ground/40 px-3 py-2"
              >
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[12px] font-bold text-black"
                  style={{ background: profile.colorSeed }}
                  aria-hidden="true"
                >
                  {profile.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{profile.name}</span>
                  <span className="block text-[11.5px] text-faint">
                    {profile.kind === 'kids' ? 'Kids profile' : 'Standard profile'}
                  </span>
                </span>
                {profile.id === viewer.profile?.id ? <Badge tone="accent">Watching</Badge> : null}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-elevated/30 p-5">
          <h2 className="text-[16px] font-semibold">Plan &amp; billing</h2>
          <InlineNotice className="mt-3">
            This self-hosted build has no payment provider connected. There is no plan, invoice or
            billing date to show, and nothing on this page pretends otherwise.
          </InlineNotice>
        </section>
        <section className="rounded-xl border border-line bg-elevated/30 p-5">
          <h2 className="text-[16px] font-semibold">Security</h2>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            Passwords are hashed with scrypt, sessions use opaque server-side tokens and every
            protected route re-checks the session. Add OAuth, MFA or a hosted identity provider
            before exposing this build publicly.
          </p>
        </section>
      </div>
    </div>
  );
}

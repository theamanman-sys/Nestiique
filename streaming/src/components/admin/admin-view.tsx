'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Switch } from '@/components/ui/controls';
import { Badge, InlineNotice } from '@/components/ui/states';
import { useToast } from '@/components/providers/toast-provider';
import { IconCheck } from '@/components/ui/icon';

type AccountRow = {
  id: string;
  email: string;
  role: 'admin' | 'viewer';
  isDemo: boolean;
  isGuest: boolean;
  createdAt: string;
};

type Deployment = {
  downloadsEnabled: boolean;
  assistantEnabled: boolean;
  announcement: string;
  updatedAt: string;
  updatedBy: string | null;
};

export function AdminView({
  viewerEmail,
  deployment,
  accounts,
  catalog,
}: {
  viewerEmail: string;
  deployment: Deployment;
  accounts: AccountRow[];
  catalog: {
    provider: string;
    providerLabel: string;
    live: boolean;
    manifestSources: number;
    licensedTitles: number;
  };
}) {
  const { notify } = useToast();
  const [settings, setSettings] = useState(deployment);
  const [saving, setSaving] = useState(false);
  const [accountList, setAccountList] = useState(accounts);
  const [announcement, setAnnouncement] = useState(deployment.announcement);

  async function saveDeployment() {
    setSaving(true);
    try {
      const response = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          downloadsEnabled: settings.downloadsEnabled,
          assistantEnabled: settings.assistantEnabled,
          announcement,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Failed to save');
      setSettings(body.settings);
      setAnnouncement(body.settings.announcement);
      notify('Deployment settings saved', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to save', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function setRole(accountId: string, role: 'admin' | 'viewer') {
    try {
      const response = await fetch('/api/admin/accounts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId, role }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? 'Failed to update role');
      setAccountList((current) =>
        current.map((account) => (account.id === accountId ? { ...account, role: body.account.role } : account)),
      );
      notify('Account role updated', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update role', 'error');
    }
  }

  return (
    <div className="px-[var(--pad-x)] pb-20 pt-6">
      <header className="mb-8">
        <h1 className="text-[26px] font-bold tracking-tight md:text-[32px]">Admin</h1>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted">
          Deployment switches are enforced server-side. Signed in as <span className="text-fg">{viewerEmail}</span>.
        </p>
      </header>

      <div className="space-y-8">
        <section className="rounded-xl border border-line bg-elevated/30">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-[16px] font-semibold">Deployment settings</h2>
            <p className="mt-1 text-[12.5px] text-muted">Control features that affect the whole site.</p>
          </div>
          <div className="divide-y divide-line px-5">
            <Switch
              label="Downloads enabled"
              description="When off, /api/downloads rejects new jobs and the UI should reflect the block."
              checked={settings.downloadsEnabled}
              onChange={(value) => setSettings((current) => ({ ...current, downloadsEnabled: value }))}
            />
            <Switch
              label="Assistant enabled"
              description="The site-scoped assistant remains read-only, but can be disabled entirely."
              checked={settings.assistantEnabled}
              onChange={(value) => setSettings((current) => ({ ...current, assistantEnabled: value }))}
            />
          </div>
          <div className="space-y-3 border-t border-line px-5 py-4">
            <Field label="Announcement banner" hint="Rendered above the app shell. Leave empty to hide.">
              <textarea
                value={announcement}
                onChange={(event) => setAnnouncement(event.target.value)}
                maxLength={500}
                rows={3}
                className="w-full rounded-lg border border-line bg-ground/60 px-3 py-2 text-sm text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/25"
                placeholder="e.g. Scheduled maintenance at 02:00 UTC."
              />
            </Field>
            <div className="flex items-center justify-between">
              <p className="text-[11.5px] text-faint">Last updated: {settings.updatedAt} {settings.updatedBy ? `by ${settings.updatedBy}` : ''}</p>
              <Button onClick={saveDeployment} disabled={saving} size="sm">
                {saving ? 'Saving…' : 'Save deployment settings'}
              </Button>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-line bg-elevated/30">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-[16px] font-semibold">Catalog health</h2>
            <p className="mt-1 text-[12.5px] text-muted">What metadata and media are actually available.</p>
          </div>
          <div className="grid gap-4 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-[11.5px] uppercase tracking-[0.12em] text-faint">Provider</p>
              <p className="mt-1 text-[14px] font-semibold">{catalog.providerLabel} {catalog.live ? '(live)' : '(dev)'}</p>
            </div>
            <div>
              <p className="text-[11.5px] uppercase tracking-[0.12em] text-faint">Media manifest</p>
              <p className="mt-1 text-[14px] font-semibold">{catalog.manifestSources} sources</p>
            </div>
            <div>
              <p className="text-[11.5px] uppercase tracking-[0.12em] text-faint">Licensed titles</p>
              <p className="mt-1 text-[14px] font-semibold">{catalog.licensedTitles}</p>
            </div>
            <div>
              <p className="text-[11.5px] uppercase tracking-[0.12em] text-faint">Provider id</p>
              <p className="mt-1 text-[14px] font-semibold">{catalog.provider}</p>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-line bg-elevated/30">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-[16px] font-semibold">Accounts</h2>
            <p className="mt-1 text-[12.5px] text-muted">Promote or demote accounts. Admin checks are always revalidated server-side.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[11.5px] uppercase tracking-[0.12em] text-faint">
                  <th className="px-5 py-2">Email</th>
                  <th className="px-5 py-2">Role</th>
                  <th className="px-5 py-2">Flags</th>
                  <th className="px-5 py-2">Created</th>
                  <th className="px-5 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {accountList.map((account) => (
                  <tr key={account.id} className="border-b border-line/60 last:border-0">
                    <td className="px-5 py-2.5 font-medium">{account.email}</td>
                    <td className="px-5 py-2.5">
                      <Badge tone={account.role === 'admin' ? 'accent' : 'neutral'}>{account.role}</Badge>
                    </td>
                    <td className="px-5 py-2.5 text-faint">
                      {account.isDemo ? 'demo' : ''}
                      {account.isDemo && account.isGuest ? ' · ' : ''}
                      {account.isGuest ? 'guest' : ''}
                    </td>
                    <td className="px-5 py-2.5 text-faint">{account.createdAt}</td>
                    <td className="px-5 py-2.5 text-right">
                      {account.role === 'admin' ? (
                        <Button variant="secondary" size="sm" onClick={() => setRole(account.id, 'viewer')}>
                          Demote to viewer
                        </Button>
                      ) : (
                        <Button variant="secondary" size="sm" onClick={() => setRole(account.id, 'admin')}>
                          <IconCheck size={14} />
                          Promote to admin
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <InlineNotice>
          All admin mutations go through <code>/api/admin/*</code> with <code>getAdminViewer()</code>. Hiding this page in the UI is not a security boundary.
        </InlineNotice>
      </div>
    </div>
  );
}

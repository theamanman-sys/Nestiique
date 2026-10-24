'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { brand, accentPresets } from '@/config/brand';
import { formatRelativeTime } from '@/lib/format';
import { Popover } from '@/components/ui/popover';
import { Switch } from '@/components/ui/controls';
import { Button } from '@/components/ui/button';
import {
  IconBell,
  IconCheck,
  IconChevronDown,
  IconDownload,
  IconMenu,
  IconMoon,
  IconSettings,
  IconSun,
  IconUser,
} from '@/components/ui/icon';
import { BrandLogo } from '@/components/brand-logo';
import { useSettings } from '@/components/providers/settings-provider';
import { useToast } from '@/components/providers/toast-provider';
import { CrackMenu } from './crack-menu';

export interface HeaderProfile {
  name: string;
  kind: 'adult' | 'kids';
  colorSeed: string;
  email: string;
}

interface AppNotificationView {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string | null;
  createdAt: string;
  readAt: string | null;
}

export function Header({
  profile,
  title,
  onOpenDrawer,
  actions,
  hideBrand = false,
}: {
  profile: HeaderProfile;
  title?: ReactNode;
  onOpenDrawer: () => void;
  actions?: ReactNode;
  hideBrand?: boolean;
}) {
  const [unread, setUnread] = useState(0);

  const loadUnread = useCallback(async () => {
    try {
      const response = await fetch('/api/notifications?unread=1', { cache: 'no-store' });
      if (!response.ok) return;
      const body = (await response.json()) as { unread: number };
      setUnread(body.unread ?? 0);
    } catch {
      /* the badge is decoration until proven otherwise */
    }
  }, []);

  useEffect(() => {
    void loadUnread();
    const timer = setInterval(loadUnread, 60000);
    return () => clearInterval(timer);
  }, [loadUnread]);

  return (
    <header className={cn(
      "flex h-[var(--header-h)] items-center gap-3",
      hideBrand ? "w-full" : "sticky top-0 z-40 border-b border-line bg-chrome/85 px-4 backdrop-blur-xl md:px-6",
    )}>
      {!hideBrand ? (
        <>
          <button
            type="button"
            onClick={onOpenDrawer}
            aria-label="Open navigation"
            className="-ml-1 flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-white/8 hover:text-fg lg:hidden"
          >
            <IconMenu size={20} />
          </button>
          <Link href="/home" className="flex items-center gap-2 lg:hidden">
            <BrandLogo size={24} />
          </Link>
        </>
      ) : (
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Open navigation"
          className="-ml-1 flex h-9 w-9 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white lg:hidden"
        >
          <IconMenu size={20} />
        </button>
      )}
      {title ? (
        <div className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-tight">{title}</div>
      ) : (
        <div className="flex-1" />
      )}
      <div className="flex items-center gap-1.5">
        {actions}
        <NotificationsMenu
          unread={unread}
          onChange={loadUnread}
        />
        <CrackMenu />
        <SettingsMenu />
        <ProfileMenu profile={profile} />
      </div>
    </header>
  );
}

function SettingsMenu() {
  const { settings, update, resolvedTheme } = useSettings();
  return (
    <Popover
      label="Settings"
      width={320}
      trigger={({ toggle, open, ref }) => (
        <button
          ref={ref}
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label="Settings"
          title="Settings"
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors',
            'hover:bg-white/8 hover:text-fg',
            open && 'bg-white/10 text-fg',
          )}
        >
          <IconSettings size={19} />
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold">Quick settings</p>
            <p className="mt-0.5 text-[11.5px] text-muted">Everything here is also in the full settings page.</p>
          </div>
          <div className="space-y-3 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[12.5px] text-muted">Theme</span>
              <div className="flex gap-1">
                {(['dark', 'light', 'system'] as const).map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    onClick={() => void update({ appearance: { ...settings.appearance, theme } })}
                    aria-pressed={settings.appearance.theme === theme}
                    className={cn(
                      'rounded-md border px-2 py-1 text-[11.5px] capitalize transition-colors',
                      settings.appearance.theme === theme
                        ? 'border-accent bg-accent/15 text-fg'
                        : 'border-line text-muted hover:text-fg',
                    )}
                  >
                    {theme === 'dark' ? <IconMoon size={12} /> : theme === 'light' ? <IconSun size={12} /> : null}
                    <span className="ml-1">{theme}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[12.5px] text-muted">Accent</p>
              <div className="flex gap-1.5">
                {accentPresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void update({ appearance: { ...settings.appearance, accent: preset.id } })}
                    aria-label={preset.label}
                    title={preset.label}
                    aria-pressed={settings.appearance.accent === preset.id}
                    className={cn(
                      'h-7 w-7 rounded-full ring-offset-2 ring-offset-surface transition-transform',
                      settings.appearance.accent === preset.id ? 'ring-2 ring-fg' : 'hover:scale-110',
                    )}
                    style={{ background: `linear-gradient(135deg, ${preset.ramp[0]}, ${preset.ramp[1]})` }}
                  />
                ))}
              </div>
            </div>
            <div className="divide-y divide-line">
              <Switch
                label="Autoplay next episode"
                checked={settings.playback.autoplayNextEpisode}
                onChange={(value) => void update({ playback: { ...settings.playback, autoplayNextEpisode: value } })}
              />
              <Switch
                label="Reduce motion"
                checked={settings.playback.reduceMotion || settings.appearance.animation !== 'full'}
                onChange={(value) =>
                  void update({
                    appearance: { ...settings.appearance, animation: value ? 'reduced' : 'full' },
                    playback: { ...settings.playback, reduceMotion: value },
                  })
                }
              />
              <Switch
                label="Personalised rows"
                description="Off shows the same shelves to every profile."
                checked={settings.privacy.personalization}
                onChange={(value) => void update({ privacy: { ...settings.privacy, personalization: value } })}
              />
            </div>
          </div>
          <div className="border-t border-line p-3">
            <Link href="/settings" onClick={close}>
              <Button variant="secondary" size="sm" className="w-full">
                Open all settings
              </Button>
            </Link>
            <p className="mt-2 text-center text-[10.5px] text-faint">
              {resolvedTheme === 'dark' ? 'Dark' : 'Light'} · {brand.wordmark}
            </p>
          </div>
        </div>
      )}
    </Popover>
  );
}

function NotificationsMenu({ unread, onChange }: { unread: number; onChange: () => void }) {
  const [items, setItems] = useState<AppNotificationView[] | null>(null);
  const { notify } = useToast();

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/notifications', { cache: 'no-store' });
      if (!response.ok) return;
      const body = (await response.json()) as { notifications: AppNotificationView[] };
      setItems(body.notifications ?? []);
    } catch {
      setItems([]);
    }
  }, []);

  return (
    <Popover
      label="Notifications"
      width={340}
      trigger={({ toggle, open, ref }) => (
        <button
          ref={ref}
          type="button"
          onClick={() => {
            toggle();
            if (!open) void load();
          }}
          aria-expanded={open}
          aria-label={`Notifications${unread > 0 ? `, ${unread} unread` : ''}`}
          title="Notifications"
          className={cn(
            'relative flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors',
            'hover:bg-white/8 hover:text-fg',
            open && 'bg-white/10 text-fg',
          )}
        >
          <IconBell size={19} />
          {unread > 0 ? (
            <span className="absolute right-1.5 top-1.5 flex h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
          ) : null}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold">Notifications</p>
            <button
              type="button"
              onClick={async () => {
                const response = await fetch('/api/notifications', { method: 'POST' });
                if (response.ok) {
                  await load();
                  onChange();
                  notify('All notifications marked as read', 'info');
                }
              }}
              className="text-[11.5px] font-medium text-accent hover:underline"
            >
              Mark all read
            </button>
          </div>
          <div className="max-h-[22rem] overflow-y-auto">
            {items === null ? (
              <p className="px-4 py-6 text-center text-[12.5px] text-muted">Loading…</p>
            ) : items.length === 0 ? (
              <p className="px-4 py-8 text-center text-[12.5px] text-muted">
                Nothing yet. Notifications appear when something actually happens — a download
                finishing, a title you saved becoming available, or a new season landing.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {items.map((item) => {
                  const body = (
                    <div className={cn('flex gap-3 px-4 py-3 transition-colors hover:bg-white/5', !item.readAt && 'bg-accent/6')}>
                      <span
                        className={cn(
                          'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                          item.readAt ? 'bg-transparent' : 'bg-accent',
                        )}
                      />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium">{item.title}</span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-muted">{item.body}</span>
                        <span className="mt-1 block text-[11px] text-faint">{formatRelativeTime(item.createdAt)}</span>
                      </span>
                    </div>
                  );
                  return (
                    <li key={item.id}>
                      {item.href ? (
                        <Link
                          href={item.href}
                          onClick={() => {
                            void fetch('/api/notifications', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ id: item.id }),
                            }).then(onChange);
                            close();
                          }}
                        >
                          {body}
                        </Link>
                      ) : (
                        body
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </Popover>
  );
}

function ProfileMenu({ profile }: { profile: HeaderProfile }) {
  const router = useRouter();
  const { notify } = useToast();

  return (
    <Popover
      label="Profile"
      width={260}
      trigger={({ toggle, open, ref }) => (
        <button
          ref={ref}
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={`Account menu for ${profile.name}`}
          className={cn(
            'ml-0.5 flex items-center gap-1 rounded-lg py-1 pl-1 pr-1.5 transition-colors hover:bg-white/8',
            open && 'bg-white/10',
          )}
        >
          <span
            className="flex h-8 w-8 items-center justify-center rounded-md text-[12px] font-bold text-black"
            style={{ background: `linear-gradient(140deg, ${profile.colorSeed}, ${profile.colorSeed}99)` }}
          >
            {profile.name.slice(0, 1).toUpperCase()}
          </span>
          <IconChevronDown size={14} className="hidden text-faint sm:block" />
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="border-b border-line px-4 py-3">
            <p className="text-[13.5px] font-semibold">{profile.name}</p>
            <p className="truncate text-[11.5px] text-muted">{profile.email}</p>
          </div>
          <div className="p-1.5">
            <Link
              href="/account"
              onClick={close}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-fg transition-colors hover:bg-white/8"
            >
              <IconUser size={16} className="text-muted" />
              Account
            </Link>
            <Link
              href="/profiles"
              onClick={close}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-fg transition-colors hover:bg-white/8"
            >
              <IconUser size={16} className="text-muted" />
              Switch profile
            </Link>
            <Link
              href="/settings"
              onClick={close}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-fg transition-colors hover:bg-white/8"
            >
              <IconSettings size={16} className="text-muted" />
              Settings
            </Link>
            <Link
              href="/downloads"
              onClick={close}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-fg transition-colors hover:bg-white/8"
            >
              <IconDownload size={16} className="text-muted" />
              Downloads
            </Link>
          </div>
          <div className="border-t border-line p-1.5">
            <button
              type="button"
              onClick={async () => {
                const response = await fetch('/api/auth/signout', { method: 'POST' });
                close();
                if (response.ok) {
                  notify('Signed out', 'info');
                  router.push('/login');
                  router.refresh();
                }
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-danger transition-colors hover:bg-danger/10"
            >
              <IconCheck size={16} className="hidden" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </Popover>
  );
}
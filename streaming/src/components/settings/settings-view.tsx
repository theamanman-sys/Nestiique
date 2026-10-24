'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { brand, accentPresets } from '@/config/brand';
import { APP_VERSION } from '@/config/changelog';
import { formatBytes } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Segmented, Select, Switch } from '@/components/ui/controls';
import { Badge, InlineNotice } from '@/components/ui/states';
import { useSettings } from '@/components/providers/settings-provider';
import { useToast } from '@/components/providers/toast-provider';
import { useDownloads } from '@/components/downloads/download-manager';
import type { PlaybackSettings } from '@/types/app';
import { BuildAssistant } from './build-assistant';
import {
  IconAlert,
  IconDownload,
  IconExternal,
  IconLock,
  IconMoon,
  IconSun,
  IconTrash,
  IconUser,
} from '@/components/ui/icon';

const SECTIONS = [
  { id: 'account', label: 'Account' },
  { id: 'playback', label: 'Playback' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'downloads', label: 'Downloads' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'privacy', label: 'Privacy & access' },
  { id: 'assistant', label: 'Build Assistant' },
  { id: 'about', label: 'About & support' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

export function SettingsView({
  profile,
  account,
  isDemo,
}: {
  profile: { id: string; name: string; kind: string; email: string };
  account: { email: string; isDemo: boolean; createdAt: string };
  isDemo: boolean;
}) {
  const [section, setSection] = useState<SectionId>('account');
  const { settings, update, saving, reset } = useSettings();
  const { notify } = useToast();
  const router = useRouter();
  const { usage, capabilities, clearFinished, jobs } = useDownloads();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const healthEnvironment =
    (health?.environment as
      | { nodeEnv?: string; sessionSecretConfigured?: boolean }
      | undefined) ?? {};
  const healthProvider = health?.provider as
    | { ok?: boolean; label?: string }
    | undefined;
  const healthMedia = health?.media as
    | { source?: string; sourceCount?: number }
    | undefined;

  useEffect(() => {
    void fetch('/api/health', { cache: 'no-store' })
      .then((response) => response.json())
      .then((body) => setHealth(body))
      .catch(() => setHealth(null));
  }, []);

  return (
    <div className="px-[var(--pad-x)] pb-20 pt-6">
      <header className="mb-6">
        <h1 className="text-[26px] font-bold tracking-tight md:text-[32px]">Settings</h1>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted">
          Preferences are saved against this profile and travel with your account.
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex flex-wrap gap-1 lg:flex-col">
            {SECTIONS.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setSection(item.id)}
                  aria-current={section === item.id ? 'true' : undefined}
                  className={cn(
                    'w-full rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors',
                    section === item.id
                      ? 'bg-white/10 text-fg'
                      : 'text-muted hover:bg-white/6 hover:text-fg',
                  )}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          {/* A — Account ---------------------------------------------------- */}
          {section === 'account' ? (
            <Section title="Account" description="Who is watching and what belongs to them.">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-elevated/40 p-4">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent/20 text-[15px] font-bold text-accent">
                  {profile.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold">
                    {profile.name}
                    {profile.kind === 'kids' ? (
                      <Badge className="ml-2" tone="accent">
                        Kids
                      </Badge>
                    ) : null}
                  </p>
                  <p className="text-[12.5px] text-muted">{account.email}</p>
                  <p className="mt-0.5 text-[11.5px] text-faint">
                    Member since {new Date(account.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="ml-auto flex gap-2">
                  <Link href="/profiles">
                    <Button variant="secondary" size="sm">
                      <IconUser size={14} />
                      Manage profiles
                    </Button>
                  </Link>
                </div>
              </div>

              {isDemo ? (
                <InlineNotice tone="warning">
                  You are signed in on the local development account. Passwords are hashed with
                  scrypt and sessions are verified server-side, but this is not a federated identity
                  provider — see <code className="rounded bg-black/30 px-1">docs/AUTHENTICATION.md</code>.
                </InlineNotice>
              ) : null}

              <div className="divide-y divide-line">
                <Switch
                  label="Signing in on another device"
                  description="Sessions last 30 days and can be ended at any time by signing out."
                  checked
                  onChange={() => notify('Sessions are managed by signing out.', 'info')}
                  disabled
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await fetch('/api/auth/signout', { method: 'POST' });
                    notify('Signed out', 'info');
                    router.push('/login');
                    router.refresh();
                  }}
                >
                  <IconLock size={14} />
                  Sign out
                </Button>
              </div>
            </Section>
          ) : null}

          {/* B — Playback --------------------------------------------------- */}
          {section === 'playback' ? (
            <Section title="Playback" description="How video behaves by default.">
              <Field label="Default playback quality" hint="Applies to adaptive streams">
                <Select
                  value={settings.playback.defaultQuality}
                  onChange={(event) =>
                    void update({
                      playback: {
                        ...settings.playback,
                        defaultQuality: event.target.value as typeof settings.playback.defaultQuality,
                      },
                    })
                  }
                >
                  <option value="auto">Auto (adaptive)</option>
                  <option value="1080">1080p</option>
                  <option value="720">720p</option>
                  <option value="480">480p</option>
                  <option value="2160">2160p</option>
                </Select>
              </Field>

              <Field label="Preferred audio language">
                <Input
                  value={settings.playback.preferredAudioLanguage}
                  maxLength={10}
                  onChange={(event) =>
                    void update({
                      playback: { ...settings.playback, preferredAudioLanguage: event.target.value },
                    })
                  }
                  placeholder="en"
                />
              </Field>

              <Field label="Default subtitles">
                <Segmented
                  label="Default subtitles"
                  value={settings.playback.defaultSubtitles}
                  onChange={(value) =>
                    void update({ playback: { ...settings.playback, defaultSubtitles: value } })
                  }
                  options={[
                    { value: 'off', label: 'Off' },
                    { value: 'english', label: 'English' },
                    { value: 'original', label: 'Original' },
                  ]}
                />
              </Field>

              <Field label="Playback speed" hint={`${settings.playback.playbackSpeed}×`}>
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.25}
                  value={settings.playback.playbackSpeed}
                  aria-label="Playback speed"
                  onChange={(event) =>
                    void update({
                      playback: { ...settings.playback, playbackSpeed: Number(event.target.value) },
                    })
                  }
                  className="w-full accent-[var(--accent)]"
                />
              </Field>

              <div className="divide-y divide-line">
                <Segmented
                  label="When a title opens"
                  value={settings.playback.startBehaviour}
                  onChange={(value) =>
                    void update({
                      playback: {
                        ...settings.playback,
                        startBehaviour: value as PlaybackSettings['startBehaviour'],
                      },
                    })
                  }
                  options={[
                    { value: 'auto-muted', label: 'Start by itself' },
                    { value: 'ask', label: 'Wait for me' },
                  ]}
                />
                <p className="px-4 pb-3 pt-1.5 text-[11.5px] leading-relaxed text-muted">
                  Browsers only allow sound on autoplay once you have clicked something on the site,
                  so starting by itself can begin muted — the player then offers a tap-for-sound
                  button.
                </p>
                <Switch
                  label="Autoplay the next episode"
                  description="Only when a next episode exists and playback is connected."
                  checked={settings.playback.autoplayNextEpisode}
                  onChange={(value) =>
                    void update({ playback: { ...settings.playback, autoplayNextEpisode: value } })
                  }
                />
                <Switch
                  label="Autoplay previews"
                  description="Muted preview clips on the homepage, when the media source provides one."
                  checked={settings.playback.autoplayPreviews}
                  onChange={(value) =>
                    void update({ playback: { ...settings.playback, autoplayPreviews: value } })
                  }
                />
                <Switch
                  label="Reduce motion"
                  description="Removes cross-fades, hover lifts and the rotating hero."
                  checked={settings.playback.reduceMotion}
                  onChange={(value) => void update({ playback: { ...settings.playback, reduceMotion: value } })}
                />
                <Switch
                  label="Data-saving mode"
                  description="Caps the player's buffer and prefers smaller artwork. Only affects streams that can adapt."
                  checked={settings.playback.dataSaver}
                  onChange={(value) => void update({ playback: { ...settings.playback, dataSaver: value } })}
                />
                <Switch
                  label="Play through this server"
                  description="Streams from this server's own media origin instead of the media host. Seeking works even when the host does not support byte ranges, and the host's address stays private."
                  checked={settings.playback.routeThroughServer}
                  onChange={(value) =>
                    void update({ playback: { ...settings.playback, routeThroughServer: value } })
                  }
                />
              </div>
            </Section>
          ) : null}

          {/* C — Appearance -------------------------------------------------- */}
          {section === 'appearance' ? (
            <Section title="Appearance" description="Theme, accent and layout density.">
              <Field label="Theme">
                <Segmented
                  label="Theme"
                  value={settings.appearance.theme}
                  onChange={(value) =>
                    void update({ appearance: { ...settings.appearance, theme: value } })
                  }
                  options={[
                    { value: 'dark', label: 'Dark', icon: <IconMoon size={13} /> },
                    { value: 'light', label: 'Light', icon: <IconSun size={13} /> },
                    { value: 'system', label: 'System' },
                  ]}
                />
              </Field>

              <Field label="Accent colour">
                <div className="flex flex-wrap gap-2">
                  {accentPresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        void update({ appearance: { ...settings.appearance, accent: preset.id } })
                      }
                      aria-pressed={settings.appearance.accent === preset.id}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] transition-colors',
                        settings.appearance.accent === preset.id
                          ? 'border-accent bg-accent/10'
                          : 'border-line text-muted hover:text-fg',
                      )}
                    >
                      <span
                        className="h-4 w-4 rounded-full"
                        style={{
                          background: `linear-gradient(135deg, ${preset.ramp[0]}, ${preset.ramp[1]})`,
                        }}
                      />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </Field>

              <Field label="Layout density">
                <Segmented
                  label="Layout density"
                  value={settings.appearance.density}
                  onChange={(value) =>
                    void update({ appearance: { ...settings.appearance, density: value } })
                  }
                  options={[
                    { value: 'comfortable', label: 'Spacious' },
                    { value: 'compact', label: 'Compact' },
                  ]}
                />
              </Field>

              <Field label="Sidebar">
                <Segmented
                  label="Sidebar"
                  value={settings.appearance.sidebar}
                  onChange={(value) =>
                    void update({ appearance: { ...settings.appearance, sidebar: value } })
                  }
                  options={[
                    { value: 'expanded', label: 'Expanded' },
                    { value: 'collapsed', label: 'Icons only' },
                    { value: 'hidden', label: 'Retracted' },
                  ]}
                />
              </Field>

              <Field label="Poster size">
                <Segmented
                  label="Poster size"
                  value={settings.appearance.posterSize}
                  onChange={(value) =>
                    void update({ appearance: { ...settings.appearance, posterSize: value } })
                  }
                  options={[
                    { value: 'small', label: 'Small' },
                    { value: 'medium', label: 'Medium' },
                    { value: 'large', label: 'Large' },
                  ]}
                />
              </Field>

              <Field label="Animation">
                <Segmented
                  label="Animation"
                  value={settings.appearance.animation}
                  onChange={(value) =>
                    void update({ appearance: { ...settings.appearance, animation: value } })
                  }
                  options={[
                    { value: 'full', label: 'Full' },
                    { value: 'reduced', label: 'Reduced' },
                    { value: 'off', label: 'Off' },
                  ]}
                />
              </Field>

              <Field label="Background artwork" hint="Hero and backdrop intensity">
                <Segmented
                  label="Background artwork"
                  value={settings.appearance.backgroundIntensity}
                  onChange={(value) =>
                    void update({ appearance: { ...settings.appearance, backgroundIntensity: value } })
                  }
                  options={[
                    { value: 'full', label: 'Full' },
                    { value: 'dimmed', label: 'Dimmed' },
                    { value: 'off', label: 'Off' },
                  ]}
                />
              </Field>

              <div className="divide-y divide-line">
                <Switch
                  label="High contrast"
                  description="Strengthens borders and removes muted text tones."
                  checked={settings.appearance.highContrast}
                  onChange={(value) =>
                    void update({ appearance: { ...settings.appearance, highContrast: value } })
                  }
                />
              </div>
            </Section>
          ) : null}

          {/* D — Downloads --------------------------------------------------- */}
          {section === 'downloads' ? (
            <Section title="Downloads" description="Defaults and storage for saved files.">
              <Field label="Default download quality">
                <Select
                  value={settings.downloads.defaultQuality}
                  onChange={(event) =>
                    void update({
                      downloads: {
                        ...settings.downloads,
                        defaultQuality: event.target.value as typeof settings.downloads.defaultQuality,
                      },
                    })
                  }
                >
                  <option value="best">Best available</option>
                  <option value="1080">1080p</option>
                  <option value="720">720p</option>
                  <option value="480">480p</option>
                </Select>
              </Field>

              <Field label="Automatic cleanup">
                <Select
                  value={settings.downloads.autoCleanup}
                  onChange={(event) => {
                    const value = event.target.value as typeof settings.downloads.autoCleanup;
                    if (value !== 'never' && !window.confirm('Completed downloads will be removed automatically. Continue?')) {
                      return;
                    }
                    void update({ downloads: { ...settings.downloads, autoCleanup: value } });
                  }}
                >
                  <option value="never">Keep everything</option>
                  <option value="keep-5">Keep the 5 most recent</option>
                  <option value="keep-10">Keep the 10 most recent</option>
                </Select>
              </Field>

              <div className="divide-y divide-line">
                <Switch
                  label="Start downloading immediately"
                  description="Skip the file picker and use the default destination."
                  checked={settings.downloads.autoStart}
                  onChange={(value) =>
                    void update({ downloads: { ...settings.downloads, autoStart: value } })
                  }
                />
                <Switch
                  label="Download on Wi-Fi only"
                  description="Uses the Network Information API where the browser exposes it; otherwise this preference is ignored rather than faked."
                  checked={settings.downloads.wifiOnly}
                  onChange={(value) => void update({ downloads: { ...settings.downloads, wifiOnly: value } })}
                />
              </div>

              <div className="rounded-xl border border-line bg-elevated/40 p-4 text-[12.5px]">
                <p className="font-semibold">Storage</p>
                <p className="mt-1.5 leading-relaxed text-muted">
                  {capabilities.storageEstimate && usage.usage != null && usage.quota != null
                    ? `${formatBytes(usage.usage)} used, about ${formatBytes(usage.quota)} available to this site.`
                    : 'This browser does not report storage usage to the page.'}
                </p>
                <p className="mt-1.5 text-muted">
                  {jobs.length} download job{jobs.length === 1 ? '' : 's'} recorded for this profile.
                </p>
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => void clearFinished()}>
                  <IconTrash size={14} />
                  Clear finished downloads
                </Button>
              </div>
            </Section>
          ) : null}

          {/* E — Notifications ------------------------------------------------ */}
          {section === 'notifications' ? (
            <Section
              title="Notifications"
              description="Only events that actually happen in this deployment can notify you."
            >
              <div className="divide-y divide-line">
                <Switch
                  label="Continue-watching reminders"
                  description="Fired once when a title becomes resumable."
                  checked={settings.notifications.continueWatching}
                  onChange={(value) =>
                    void update({ notifications: { ...settings.notifications, continueWatching: value } })
                  }
                />
                <Switch
                  label="Download complete"
                  description="Fired when a download finishes successfully."
                  checked={settings.notifications.downloadComplete}
                  onChange={(value) =>
                    void update({ notifications: { ...settings.notifications, downloadComplete: value } })
                  }
                />
                <Switch
                  label="Watchlist availability"
                  description="Fired when a title on your watchlist gains a release date in the provider."
                  checked={settings.notifications.watchlistAvailable}
                  onChange={(value) =>
                    void update({ notifications: { ...settings.notifications, watchlistAvailable: value } })
                  }
                />
                <Switch
                  label="New releases"
                  description="Fired when the provider announces upcoming releases you might like."
                  checked={settings.notifications.newReleases}
                  onChange={(value) =>
                    void update({ notifications: { ...settings.notifications, newReleases: value } })
                  }
                />
                <Switch
                  label="Product announcements"
                  description="Not used in this build; nothing is sent to a mailing list."
                  checked={settings.notifications.productAnnouncements}
                  onChange={(value) =>
                    void update({ notifications: { ...settings.notifications, productAnnouncements: value } })
                  }
                />
              </div>
              <InlineNotice>
                Email and push delivery are not implemented. Notifications live in this app and in
                your account, and nothing is sent anywhere else.
              </InlineNotice>
            </Section>
          ) : null}

          {/* F — Privacy & accessibility -------------------------------------- */}
          {section === 'privacy' ? (
            <Section title="Privacy & accessibility" description="What is stored, and how you browse.">
              <div className="divide-y divide-line">
                <Switch
                  label="Save viewing history"
                  description="Turning this off stops new entries; existing ones stay until you clear them."
                  checked={settings.privacy.saveViewingHistory}
                  onChange={(value) =>
                    void update({ privacy: { ...settings.privacy, saveViewingHistory: value } })
                  }
                />
                <Switch
                  label="Save search history"
                  description="Kept in this browser only and never sent to a third party."
                  checked={settings.privacy.saveSearchHistory}
                  onChange={(value) =>
                    void update({ privacy: { ...settings.privacy, saveSearchHistory: value } })
                  }
                />
                <Switch
                  label="Personalised rows"
                  description="Off means every profile sees the same shelves, chosen from genre rather than from your activity."
                  checked={settings.privacy.personalization}
                  onChange={(value) =>
                    void update({ privacy: { ...settings.privacy, personalization: value } })
                  }
                />
                <Switch
                  label="Reduced motion"
                  description="Equivalent to your system preference; kept separate so it can be forced on."
                  checked={settings.privacy.reducedMotion}
                  onChange={(value) => void update({ privacy: { ...settings.privacy, reducedMotion: value } })}
                />
                <Switch
                  label="Screen-reader hints"
                  description="Adds spoken context to playback controls and library counters."
                  checked={settings.privacy.screenReaderHints}
                  onChange={(value) =>
                    void update({ privacy: { ...settings.privacy, screenReaderHints: value } })
                  }
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void exportMyData()}
                >
                  <IconDownload size={14} />
                  Export my data (JSON)
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    await fetch('/api/search/recents', { method: 'DELETE' });
                    notify('Search history cleared', 'info');
                  }}
                >
                  Clear search history
                </Button>
                <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
                  <IconTrash size={14} />
                  Delete my account
                </Button>
              </div>

              <div className="rounded-xl border border-line bg-elevated/40 p-4">
                <p className="text-[13px] font-semibold">Keyboard</p>
                <ul className="mt-2 grid gap-1.5 text-[12.5px] text-muted sm:grid-cols-2">
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">/</kbd> focus search</li>
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">Space</kbd> play / pause</li>
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">← →</kbd> seek 5 seconds</li>
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">↑ ↓</kbd> volume</li>
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">M</kbd> mute</li>
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">F</kbd> fullscreen</li>
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">C</kbd> subtitles</li>
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">P</kbd> picture in picture</li>
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">Esc</kbd> leave the player</li>
                  <li><kbd className="rounded bg-ground px-1.5 py-0.5">0–9</kbd> jump to 0–90%</li>
                </ul>
              </div>
            </Section>
          ) : null}

          {/* H — Build Assistant --------------------------------------------- */}
          {section === 'assistant' ? (
            <Section
              title="Build Assistant"
              description="Tell a developer — or a coding agent with repository access — how this project should be built."
            >
              <BuildAssistant />
            </Section>
          ) : null}

          {/* G — About ------------------------------------------------------- */}
          {section === 'about' ? (
            <Section title="About & support" description="What this build is and what it is connected to.">
              <dl className="grid gap-3 sm:grid-cols-2">
                <Info label="Application" value={`${brand.name} ${APP_VERSION}`} />
                <Info label="Environment" value={healthEnvironment.nodeEnv ?? '—'} />
                <Info label="Catalog provider" value={healthProvider?.label ?? '—'} />
                <Info
                  label="Media manifest"
                  value={
                    healthMedia
                      ? `${healthMedia.source} · ${healthMedia.sourceCount ?? 0} sources`
                      : '—'
                  }
                />
                <Info
                  label="Session signing"
                  value={
                    health
                      ? healthEnvironment.sessionSecretConfigured
                        ? 'Configured'
                        : 'Ephemeral (development)'
                      : '—'
                  }
                />
                <Info
                  label="Provider check"
                  value={healthProvider ? String(healthProvider.ok) : '—'}
                />
              </dl>

              {health && !healthEnvironment.sessionSecretConfigured ? (
                <InlineNotice tone="warning">
                  <IconAlert size={13} className="mr-1 inline" />
                  Sessions are signed with an ephemeral secret, so restarting the server signs
                  everyone out. Set <code className="rounded bg-black/30 px-1">CINEXA_SESSION_SECRET</code> before deploying.
                </InlineNotice>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => void verifyProvider()}>
                  Verify provider connection
                </Button>
                <Link href="/api/health" target="_blank">
                  <Button variant="ghost" size="sm">
                    <IconExternal size={14} />
                    Open health JSON
                  </Button>
                </Link>
              </div>

              <div className="divide-y divide-line">
                <LinkRow label="Help centre" href={brand.links.help} />
                <LinkRow label="Terms of use" href={brand.links.terms} />
                <LinkRow label="Privacy policy" href={brand.links.privacy} />
                <LinkRow label="Service status" href={brand.links.status} />
              </div>

              <div className="rounded-xl border border-line bg-elevated/40 p-4 text-[12px] leading-relaxed text-muted">
                <p className="font-semibold text-fg">Open-source licences</p>
                <ul className="mt-2 space-y-1">
                  <li>Next.js — MIT</li>
                  <li>React — MIT</li>
                  <li>Tailwind CSS — MIT</li>
                  <li>hls.js — BSD-3-Clause</li>
                  <li>zod — MIT</li>
                  <li>Sample media: Big Buck Bunny and Sintel, Blender Foundation, CC BY 3.0</li>
                </ul>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" onClick={reset}>
                  Reset all preferences
                </Button>
                {saving ? <span className="self-center text-[12px] text-faint">Saving…</span> : null}
              </div>
            </Section>
          ) : null}
        </div>
      </div>

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this account?"
        description="This removes the account, its profiles, watchlists, progress, downloads metadata and instructions. It cannot be undone."
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                const response = await fetch('/api/account', { method: 'DELETE' });
                setDeleteOpen(false);
                if (response.ok) {
                  router.push('/login');
                  router.refresh();
                } else {
                  notify('Could not delete the account', 'error');
                }
              }}
            >
              Delete permanently
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-muted">
          Files you already saved to your own disk through the browser&apos;s download manager are not
          touched — this only clears what the site stored.
        </p>
      </Dialog>
    </div>
  );

  async function verifyProvider() {
    const response = await fetch('/api/health', { cache: 'no-store' });
    const body = (await response.json()) as { provider?: { ok?: boolean; label?: string }; media?: { sampleReachable?: boolean } };
    if (body.provider?.ok) {
      notify(`Provider OK — ${body.provider.label}`, 'success');
    } else {
      notify('Provider check failed — open the health JSON for detail.', 'error');
    }
  }

  async function exportMyData() {
    const [library, notifications, instructions, downloads] = await Promise.all([
      fetch('/api/library/state').then((r) => r.json()),
      fetch('/api/notifications').then((r) => r.json()),
      fetch('/api/instructions').then((r) => r.json()),
      fetch('/api/downloads').then((r) => r.json()),
    ]);
    const payload = {
      exportedAt: new Date().toISOString(),
      account: { email: account.email },
      profile: { name: profile.name, kind: profile.kind },
      settings,
      library,
      notifications,
      instructions,
      downloads,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${brand.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-data-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    notify('Your data was exported as JSON', 'success');
  }
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-5" aria-label={title}>
      <header>
        <h2 className="text-[17px] font-bold tracking-tight">{title}</h2>
        <p className="mt-1 text-[13px] text-muted">{description}</p>
      </header>
      {children}
    </section>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-elevated/40 px-3.5 py-3">
      <dt className="text-[11.5px] uppercase tracking-[0.1em] text-faint">{label}</dt>
      <dd className="mt-1 text-[13px] text-fg">{value}</dd>
    </div>
  );
}

function LinkRow({ label, href }: { label: string; href: string }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 py-3 text-[13px] transition-colors hover:text-fg"
    >
      <span className="text-muted">{label}</span>
      <IconExternal size={14} className="text-faint" />
    </Link>
  );
}
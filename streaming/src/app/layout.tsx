import type { Metadata, Viewport } from 'next';
import { cache } from 'react';
import './globals.css';
import { brand } from '@/config/brand';
import { AppProviders } from '@/components/providers/app-providers';
import { getViewer } from '@/server/auth';
import { getSettings, listContinueWatching, listWatchlist } from '@/server/db/repository';
import { environmentReport } from '@/server/env';

/**
 * Memoised per request. The root layout runs on every navigation, so the same
 * profile/settings/watchlist lookups must not be repeated for the layout and
 * again for the page below it.
 */
const loadSessionState = cache(async () => {
  const viewer = await getViewer();
  const profileId = viewer?.profile?.id ?? null;
  if (!profileId) {
    return { viewer, settings: await getSettings('anonymous'), watchlist: [], progress: [] };
  }
  const [settings, watchlist, progress] = await Promise.all([
    getSettings(profileId),
    listWatchlist(profileId),
    listContinueWatching(profileId, 40),
  ]);
  return { viewer, settings, watchlist, progress };
});

export const metadata: Metadata = {
  metadataBase: new URL('http://localhost:3000'),
  title: {
    default: `${brand.name} — ${brand.tagline}`,
    template: `%s · ${brand.name}`,
  },
  description: `${brand.name} is a cinematic streaming platform: an endless browsable catalog, watchlists, downloads and a professional player.`,
  applicationName: brand.name,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#07070a' },
    { media: '(prefers-color-scheme: light)', color: '#f6f6f8' },
  ],
  colorScheme: 'dark light',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { settings, watchlist, progress } = await loadSessionState();
  const report = environmentReport();

  return (
    <html lang="en" data-theme="dark" data-accent="netflix" suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <AppProviders
          settings={settings}
          watchlistIds={watchlist.map((item) => item.id)}
          progress={progress.map((entry) => ({
            titleId: entry.titleId,
            positionSeconds: entry.positionSeconds,
            durationSeconds: entry.durationSeconds,
            completed: entry.completed,
            updatedAt: entry.updatedAt,
          }))}
          devMode={!report.sessionSecretConfigured}
          catalogProvider={report.catalogProvider}
        >
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
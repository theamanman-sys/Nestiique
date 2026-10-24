'use client';

import type { ReactNode } from 'react';
import type { UserSettings } from '@/types/app';
import { SettingsProvider } from './settings-provider';
import { ToastProvider } from './toast-provider';
import { LibraryProvider, type ProgressEntry } from './library-provider';
import { DownloadProvider } from '@/components/downloads/download-manager';

/**
 * Client provider stack. Order matters: toasts first so every other provider
 * can surface failures, settings next so the DOM is themed before paint, then
 * the library (which may toast).
 */
export function AppProviders({
  children,
  settings,
  watchlistIds,
  progress,
  devMode,
  catalogProvider,
}: {
  children: ReactNode;
  settings: UserSettings;
  watchlistIds: string[];
  progress: ProgressEntry[];
  devMode: boolean;
  catalogProvider: string;
}) {
  return (
    <ToastProvider>
      <SettingsProvider initial={settings}>
        <DownloadProvider>
          <LibraryProvider initialWatchlist={watchlistIds} initialProgress={progress}>
            <div
              data-dev-mode={devMode ? 'true' : 'false'}
              data-catalog-provider={catalogProvider}
              className="contents"
            >
              {children}
            </div>
          </LibraryProvider>
        </DownloadProvider>
      </SettingsProvider>
    </ToastProvider>
  );
}
import 'server-only';

/**
 * Update checker.
 *
 * Two honest modes:
 *
 *  - **Configured feed** — set `CINEXA_UPDATE_FEED_URL` to a JSON endpoint
 *    returning `{ version, url?, notes? }`. The check compares that version
 *    against the running build and reports whether one is available.
 *  - **No feed** — the check says so. It does not pretend to have phoned home.
 *
 * The local changelog is always shown, because it is a true record of what is in
 * this codebase.
 */

import { z } from 'zod';
import { APP_VERSION, CHANGELOG, KNOWN_LIMITATIONS } from '@/config/changelog';
import { env } from '@/server/env';

const remoteSchema = z.object({
  version: z.string().min(1),
  url: z.string().url().optional(),
  notes: z.string().max(2000).optional(),
});

export interface UpdateReport {
  currentVersion: string;
  checkedAt: string;
  /** `remote` = a feed answered. `local` = only the bundled changelog is known. */
  source: 'remote' | 'local';
  updateAvailable: boolean;
  latestKnownVersion: string;
  releaseUrl: string | null;
  /** Present when the check itself failed, so the UI can say what broke. */
  error: string | null;
  changelog: typeof CHANGELOG;
  knownLimitations: string[];
}

function updateFeedUrl(): string | null {
  const raw = process.env.CINEXA_UPDATE_FEED_URL;
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function checkForUpdates(): Promise<UpdateReport> {
  const base: UpdateReport = {
    currentVersion: APP_VERSION,
    checkedAt: new Date().toISOString(),
    source: 'local',
    updateAvailable: false,
    latestKnownVersion: APP_VERSION,
    releaseUrl: null,
    error: null,
    changelog: CHANGELOG,
    knownLimitations: KNOWN_LIMITATIONS,
  };

  const feed = updateFeedUrl();
  if (!feed) {
    return {
      ...base,
      error:
        'No update channel is configured for this deployment (CINEXA_UPDATE_FEED_URL is unset), so nothing was checked online. What you see is the changelog bundled with this build.',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(feed, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      next: { revalidate: 300 },
    });
    if (!response.ok) {
      return { ...base, error: `The update feed answered ${response.status}.` };
    }
    const parsed = remoteSchema.safeParse(await response.json());
    if (!parsed.success) {
      return { ...base, error: 'The update feed did not return a recognisable version payload.' };
    }
    return {
      ...base,
      source: 'remote',
      latestKnownVersion: parsed.data.version,
      updateAvailable: parsed.data.version !== APP_VERSION,
      releaseUrl: parsed.data.url ?? null,
      error: null,
    };
  } catch (error) {
    return {
      ...base,
      error:
        error instanceof Error && error.name === 'AbortError'
          ? 'The update feed timed out.'
          : `Could not reach the update feed: ${error instanceof Error ? error.message : 'unknown error'}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export { env };

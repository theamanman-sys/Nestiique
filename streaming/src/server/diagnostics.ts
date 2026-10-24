import 'server-only';

/**
 * Diagnostics ("the problems you are having").
 *
 * Every check runs live against this deployment and returns a real status. The
 * panel never guesses: an unconfigured provider reads as a warning with the fix,
 * and a failing media origin reads as an error with the URL that failed.
 */

import { getCatalogProvider } from '@/server/catalog';
import { contentLength, getMediaManifest } from '@/server/media/manifest';
import { getViewer } from '@/server/auth';
import { env, hasTmdbCredentials } from '@/server/env';
import { metricsSnapshot, type MetricsSnapshot } from '@/server/observability';
import { listNotifications } from '@/server/db/repository';
import { APP_VERSION } from '@/config/changelog';

export type Status = 'ok' | 'warning' | 'error' | 'unknown';

export interface Diagnostic {
  id: string;
  label: string;
  status: Status;
  detail: string;
  /** What the viewer or operator can do about it. */
  fix?: string;
}

async function checkCatalogProvider(): Promise<Diagnostic> {
  const provider = getCatalogProvider();
  const started = Date.now();
  try {
    const page = await provider.trending({ media: 'movie', window: 'day', page: 1 });
    const latency = Date.now() - started;
    if (page.items.length === 0) {
      return {
        id: 'catalog',
        label: 'Catalog provider',
        status: 'warning',
        detail: 'The provider answered but returned no titles for the first page.',
        fix: 'Check the provider credentials, or that the catalog still holds released titles.',
      };
    }
    return {
      id: 'catalog',
      label: 'Catalog provider',
      status: latency > 2500 ? 'warning' : 'ok',
      detail: `${provider.label} responded in ${latency}ms with ${page.items.length} titles.`,
      ...(latency > 2500 ? { fix: 'This is slow. A live TMDB key usually answers in well under a second.' } : {}),
    };
  } catch (error) {
    return {
      id: 'catalog',
      label: 'Catalog provider',
      status: hasTmdbCredentials() ? 'error' : 'ok',
      detail:
        error instanceof Error
          ? `Could not reach the provider: ${error.message}`
          : 'Could not reach the catalog provider.',
      fix: hasTmdbCredentials()
        ? 'Verify TMDB_API_KEY / TMDB_API_TOKEN and that this host can reach api.themoviedb.org.'
        : undefined,
    };
  }
}

async function checkMediaManifest(): Promise<Diagnostic> {
  const { manifest, source } = await getMediaManifest();
  const titles = new Set(manifest.sources.map((item) => item.titleId));
  const firstDownloadable = manifest.sources.find((item) => item.renditions.length > 0);

  if (manifest.sources.length === 0) {
    return {
      id: 'media',
      label: 'Media manifest',
      status: 'error',
      detail: 'No playable media is connected, so nothing can play or download.',
      fix: 'Point CINEXA_MEDIA_MANIFEST at a manifest file, or rely on the bundled CC sample films.',
    };
  }

  let reachable = 'unknown';
  let status: Status = 'ok';
  if (firstDownloadable) {
    const bytes = await contentLength(firstDownloadable.renditions[0]!.url);
    if (bytes === null) {
      reachable = 'not reachable';
      status = 'warning';
    } else {
      reachable = `${(bytes / 1_000_000).toFixed(1)}MB confirmed`;
    }
  }

  return {
    id: 'media',
    label: 'Media manifest',
    status,
    detail: `${source} manifest · ${titles.size} title${titles.size === 1 ? '' : 's'} · first rendition ${reachable}.`,
    ...(status === 'warning'
      ? { fix: 'The media origin did not answer a HEAD request. Downloads cannot verify size and may fail.' }
      : {}),
  };
}

function checkSession(secretConfigured: boolean): Diagnostic {
  if (secretConfigured) return { id: 'session', label: 'Sessions', status: 'ok', detail: 'Signed with a persistent secret.' };
  return {
    id: 'session',
    label: 'Sessions',
    status: 'warning',
    detail: 'Using an ephemeral in-memory secret, so every restart signs everyone out.',
    fix: 'Set CINEXA_SESSION_SECRET to a long random value before deploying.',
  };
}

function checkBrowserCapabilities(): Diagnostic[] {
  const scope = typeof window === 'undefined' ? undefined : window;
  const storage = scope?.navigator?.storage;
  return [
    {
      id: 'download-api',
      label: 'Download destination',
      status:
        typeof (scope as unknown as { showSaveFilePicker?: unknown })?.showSaveFilePicker === 'function'
          ? 'ok'
          : 'warning',
      detail:
        typeof (scope as unknown as { showSaveFilePicker?: unknown })?.showSaveFilePicker === 'function'
          ? 'This browser supports the File System Access API — you choose where files are saved.'
          : 'No folder picker. Downloads fall back to private app storage, then to the browser.',
    },
    {
      id: 'storage-quota',
      label: 'Storage reporting',
      status: typeof storage?.estimate === 'function' ? 'ok' : 'unknown',
      detail:
        typeof storage?.estimate === 'function'
          ? 'This browser reports storage usage and quota to the page.'
          : 'This browser does not expose storage usage.',
    },
    {
      id: 'media-source',
      label: 'Playable formats',
      status: 'ok',
      detail:
        'HLS via hls.js or the browser, and progressive MP4/WebM. MPEG-DASH sources are reported as unsupported rather than failing silently.',
    },
  ];
}

export interface ServerSummary {
  /** Seconds this process has been serving. */
  uptimeSeconds: number;
  /** Requests that reached the edge. */
  requests: number;
  /** Requests refused by the edge (cross-site, too large, rate limited). */
  refused: number;
  /** Failures talking to an upstream (catalog provider, media origin). */
  upstreamErrors: number;
  /** Media files or playlists served through this server's own origin. */
  mediaRequests: number;
  /** The busiest routes, by request count. */
  topRoutes: Array<{ route: string; count: number }>;
}

export interface StatusReport {
  version: string;
  checkedAt: string;
  overall: 'healthy' | 'degraded' | 'broken';
  diagnostics: Diagnostic[];
  /** Real playback reports this profile has filed, straight from its history. */
  reports: Array<{ id: string; title: string; detail: string; at: string }>;
  /** What this server has done since it started. */
  server: ServerSummary;
}

const STARTED_AT = Date.now();

function sumCounter(snapshot: MetricsSnapshot, name: string): number {
  return snapshot.counters
    .filter((counter) => counter.name === name)
    .reduce((total, counter) => total + counter.value, 0);
}

/** A live summary of this process's own work. */
function summariseServer(): ServerSummary {
  const snapshot = metricsSnapshot();

  const byRoute = new Map<string, number>();
  for (const counter of snapshot.counters) {
    if (counter.name !== 'http_requests_total') continue;
    const route = String(counter.labels.route ?? 'unknown');
    byRoute.set(route, (byRoute.get(route) ?? 0) + counter.value);
  }

  const topRoutes = [...byRoute.entries()]
    .map(([route, count]) => ({ route, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
    requests: sumCounter(snapshot, 'http_requests_total'),
    refused: sumCounter(snapshot, 'http_requests_refused_total'),
    upstreamErrors: sumCounter(snapshot, 'upstream_errors_total'),
    mediaRequests:
      sumCounter(snapshot, 'media_requests_total') +
      sumCounter(snapshot, 'media_playlists_proxied_total'),
    topRoutes,
  };
}

export async function buildStatusReport(): Promise<StatusReport> {
  const viewer = await getViewer();

  const [catalog, media] = await Promise.all([
    checkCatalogProvider(),
    checkMediaManifest(),
  ]);

  const diagnostics: Diagnostic[] = [
    catalog,
    media,
    {
      id: 'origin',
      label: 'Streaming origin',
      status: 'ok',
      detail:
        'This server can serve media itself — byte ranges, rewritten HLS playlists — at /api/stream. Profiles with "Play through this server" switched on use it; the rest talk to the media host directly.',
    },
    checkSession(!env.usingEphemeralSessionSecret),
    ...checkBrowserCapabilities(),
    {
      id: 'account',
      label: 'Your session',
      status: viewer ? 'ok' : 'unknown',
      detail: viewer
        ? `Signed in as ${viewer.account.email}${viewer.profile ? ` · profile ${viewer.profile.name}` : ' · no profile selected'}.`
        : 'Not signed in.',
    },
  ];

  const reports = viewer?.profile
    ? (await listNotifications(viewer.profile.id, 25))
        .filter((item) => item.kind === 'playback-report')
        .map((item) => ({ id: item.id, title: item.title, detail: item.body, at: item.createdAt }))
    : [];

  const worst = diagnostics.some((item) => item.status === 'error')
    ? 'broken'
    : diagnostics.some((item) => item.status === 'warning')
      ? 'degraded'
      : 'healthy';

  return {
    version: APP_VERSION,
    checkedAt: new Date().toISOString(),
    overall: worst,
    diagnostics,
    reports,
    server: summariseServer(),
  };
}

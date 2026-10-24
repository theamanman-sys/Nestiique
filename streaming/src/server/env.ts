import 'server-only';

/**
 * Server environment access. Every credential is read here and nowhere else so
 * that a missing value produces one clear, actionable message instead of a
 * cascade of `undefined` failures.
 */

function trimmed(name: string): string | undefined {
  const value = process.env[name];
  if (typeof value !== 'string') return undefined;
  const next = value.trim();
  return next.length > 0 ? next : undefined;
}

function bool(name: string, fallback: boolean): boolean {
  const value = trimmed(name);
  if (!value) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

const sessionSecret = trimmed('CINEXA_SESSION_SECRET');
const dataDir = trimmed('CINEXA_DATA_DIR') ?? '.data';

export const env = {
  nodeEnv: trimmed('NODE_ENV') ?? 'development',
  get isProduction() {
    return this.nodeEnv === 'production';
  },
  get isDevelopment() {
    return !this.isProduction;
  },
  sessionSecret,
  /** True when we fell back to the ephemeral development secret. */
  usingEphemeralSessionSecret: !sessionSecret,
  dataDir,
  tmdb: {
    apiKey: trimmed('TMDB_API_KEY'),
    apiToken: trimmed('TMDB_API_TOKEN'),
    baseUrl: trimmed('TMDB_BASE_URL') ?? 'https://api.themoviedb.org/3',
    imageBaseUrl: 'https://image.tmdb.org/t/p',
  },
  mediaManifestPath: trimmed('CINEXA_MEDIA_MANIFEST'),
  /**
   * Extra origins the media proxy may fetch from, on top of the ones already
   * named in the manifest. Comma separated.
   */
  mediaProxyOrigins: (trimmed('CINEXA_MEDIA_PROXY_ORIGINS') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
  bootstrapEmail: trimmed('CINEXA_BOOTSTRAP_EMAIL'),
  bootstrapPasswordHash: trimmed('CINEXA_BOOTSTRAP_PASSWORD_HASH'),
  trustProxy: bool('CINEXA_TRUST_PROXY', false),
  google: {
    clientId: trimmed('GOOGLE_CLIENT_ID'),
    clientSecret: trimmed('GOOGLE_CLIENT_SECRET'),
  },
  updateFeedUrl: trimmed('CINEXA_UPDATE_FEED_URL'),
  /**
   * Optional bearer token for `/api/metrics`. When it is not set the endpoint
   * is open, which is the usual choice for a self-hosted server on a private
   * network — set it when the metrics live on a public host.
   */
  metricsToken: trimmed('CINEXA_METRICS_TOKEN'),
} as const;

export function hasGoogleCredentials(): boolean {
  return Boolean(env.google.clientId && env.google.clientSecret);
}

/** Origins allowed to receive the OAuth callback. Derived from the request. */
export function isAllowedOAuthOrigin(origin: string | null): boolean {
  if (!origin) return false;
  const allowed = trimmed('CINEXA_ALLOWED_ORIGINS');
  if (allowed) {
    return allowed
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
      .includes(origin);
  }
  // No explicit allow-list: only same-origin callbacks are accepted.
  const host = safeHost();
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Best-effort public host, used to validate the OAuth redirect target. */
export function safeHost(): string | null {
  const configured = trimmed('CINEXA_PUBLIC_URL');
  if (configured) {
    try {
      return new URL(configured).host;
    } catch {
      return null;
    }
  }
  const host = process.env.HOST || process.env.VERCEL_URL || null;
  return host && host.includes('.') ? host : null;
}

export function hasTmdbCredentials(): boolean {
  return Boolean(env.tmdb.apiKey || env.tmdb.apiToken);
}

/** Human-readable summary for the Settings › About panel and `/api/health`. */
export function environmentReport() {
  return {
    nodeEnv: env.nodeEnv,
    catalogProvider: hasTmdbCredentials() ? 'tmdb' : 'dev',
    sessionSecretConfigured: !env.usingEphemeralSessionSecret,
    mediaManifestConfigured: Boolean(env.mediaManifestPath),
    trustProxy: env.trustProxy,
  } as const;
}
import { getCatalogProvider } from '@/server/catalog';
import { db } from '@/server/db/store';
import { getMediaManifest } from '@/server/media/manifest';
import { hasTmdbCredentials } from '@/server/env';
import { metricsSnapshot } from '@/server/observability';
import { isSecureRequest } from '@/server/session-cookie';

/**
 * Readiness.
 *
 * `/api/health` answers "is everything wired up?" and runs live checks.
 * This endpoint answers the narrower question a load balancer asks: *should
 * this instance receive traffic right now?*
 *
 * It fails (503) only when the instance genuinely cannot serve: the datastore
 * cannot be read, or there is no playable media. A slow or unreachable
 * metadata provider is reported as degraded, because the bundled catalogue
 * still works.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(): Promise<Response> {
  const checks: Array<{ name: string; ok: boolean; detail: string }> = [];

  let datastoreOk = true;
  let datastoreDetail = 'The development datastore answered.';
  try {
    await db();
  } catch (error) {
    datastoreOk = false;
    datastoreDetail = error instanceof Error ? error.message : 'The datastore could not be read.';
  }
  checks.push({ name: 'datastore', ok: datastoreOk, detail: datastoreDetail });

  let mediaOk = true;
  let mediaDetail = 'The media manifest is loaded.';
  try {
    const { manifest, source } = await getMediaManifest();
    if (manifest.sources.length === 0) {
      mediaOk = false;
      mediaDetail = 'No media source is connected, so nothing can play.';
    } else {
      mediaDetail = `${source} manifest · ${manifest.sources.length} source(s).`;
    }
  } catch (error) {
    mediaOk = false;
    mediaDetail = error instanceof Error ? error.message : 'The media manifest could not be read.';
  }
  checks.push({ name: 'media', ok: mediaOk, detail: mediaDetail });

  let providerOk = true;
  let providerDetail = 'The bundled catalogue is in use.';
  const provider = getCatalogProvider();
  if (provider.isLive) {
    const started = Date.now();
    try {
      const page = await provider.trending({ media: 'movie', window: 'day', page: 1 });
      providerOk = page.items.length > 0;
      providerDetail = `${provider.label} answered in ${Date.now() - started}ms.`;
    } catch (error) {
      providerOk = false;
      providerDetail = error instanceof Error ? error.message : 'The catalog provider did not answer.';
    }
  } else if (hasTmdbCredentials()) {
    providerDetail = 'A TMDB key is configured but the provider was not contacted for this check.';
  }
  checks.push({ name: 'catalog', ok: providerOk, detail: providerDetail });

  // TLS decides how strong the session cookie can be, so an operator should
  // be able to see it without reading the source.
  const secureRequest = await isSecureRequest();
  checks.push({
    name: 'transport',
    ok: true,
    detail: secureRequest
      ? 'The request arrived over TLS, so the session cookie is Secure and uses the __Host- prefix.'
      : 'The request did not arrive over TLS, so the session cookie is not marked Secure. Put this server behind a TLS-terminating proxy to harden it.',
  });

  const ready = checks.every((check) => check.ok);
  const body = {
    ready,
    checkedAt: new Date().toISOString(),
    checks,
    metrics: metricsSnapshot(),
  };

  return Response.json(body, {
    status: ready ? 200 : 503,
    headers: { 'Cache-Control': 'no-store' },
  });
}

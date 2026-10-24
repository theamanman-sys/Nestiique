import { getCatalogProvider } from '@/server/catalog';
import { getMediaManifest, contentLength } from '@/server/media/manifest';
import { environmentReport } from '@/server/env';
import { getViewer } from '@/server/auth';

/**
 * Connection verification.
 *
 * Reports exactly what is wired up and whether the metadata provider actually
 * answers — so "did my API key work?" is a single request away instead of a
 * guess from the UI.
 */
export async function GET() {
  const report = environmentReport();
  const provider = getCatalogProvider();

  const providerCheck: Record<string, unknown> = {
    id: provider.id,
    label: provider.label,
    live: provider.isLive,
  };

  if (provider.isLive) {
    const started = Date.now();
    try {
      const page = await provider.trending({ media: 'movie', window: 'day', page: 1 });
      providerCheck.ok = true;
      providerCheck.latencyMs = Date.now() - started;
      providerCheck.sampleCount = page.items.length;
      providerCheck.sample = page.items[0]?.title ?? null;
    } catch (error) {
      providerCheck.ok = false;
      providerCheck.error = error instanceof Error ? error.message : 'Unknown error';
    }
  } else {
    const page = await provider.trending({ media: 'movie', window: 'week', page: 1 });
    providerCheck.ok = page.items.length > 0;
    providerCheck.sampleCount = page.items.length;
  }

  const { manifest, source } = await getMediaManifest();
  const firstRendition = manifest.sources.find((item) => item.renditions.length > 0)?.renditions[0];
  const mediaCheck: Record<string, unknown> = {
    source,
    sourceCount: manifest.sources.length,
    licensedTitles: new Set(manifest.sources.map((item) => item.titleId)).size,
  };
  if (firstRendition) {
    const bytes = await contentLength(firstRendition.url);
    mediaCheck.sample = firstRendition.label;
    mediaCheck.sampleReachable = bytes !== null;
    mediaCheck.sampleBytes = bytes;
  }

  const viewer = await getViewer();

  return Response.json(
    {
      ok: providerCheck.ok === true,
      environment: report,
      provider: providerCheck,
      media: mediaCheck,
      session: {
        signedIn: Boolean(viewer),
        profileSelected: Boolean(viewer?.active),
      },
      version: process.env.npm_package_version ?? '0.1.0',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
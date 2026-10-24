import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import { getDeploymentSettings, getSettings } from '@/server/db/repository';
import { listDownloads, removeDownload, upsertDownload, pushNotification, clearFinishedDownloads } from '@/server/db/repository';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';
import { newId } from '@/server/crypto';

const jobSchema = z.object({
  id: z.string().max(64).optional(),
  titleId: z.string().min(1).max(200),
  titleName: z.string().min(1).max(300),
  posterUrl: z.string().max(600).nullable(),
  renditionId: z.string().min(1).max(120),
  renditionLabel: z.string().min(1).max(120),
  url: z
    .string()
    .max(2000)
    .refine(
      (value) => {
        if (value.startsWith('/') && !value.startsWith('//')) return true;
        try {
          new URL(value);
          return true;
        } catch {
          return false;
        }
      },
      { message: 'must be an absolute URL or a site-relative path' },
    ),
  status: z.enum(['queued', 'downloading', 'paused', 'completed', 'failed', 'cancelled']),
  bytesTotal: z.number().int().nonnegative().nullable(),
  bytesDone: z.number().int().nonnegative(),
  method: z.enum(['fsa', 'browser']),
  error: z.string().max(500).nullable(),
  fileName: z.string().max(200).nullable(),
});

/**
 * Download job bookkeeping.
 *
 * The bytes themselves never pass through this server: they are streamed
 * straight from the media origin to the browser (File System Access API) or to
 * the browser's own download manager. This endpoint only records state that
 * needs to survive a reload, scoped to the signed-in profile.
 */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    const [downloads, deployment] = await Promise.all([
      listDownloads(user.profileId),
      getDeploymentSettings(),
    ]);
    return json({ downloads, downloadsEnabled: deployment.downloadsEnabled });
  } catch (error) {
    return handleRouteError(error, 'list downloads');
  }
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });

    const limit = rateLimit(`downloads:${clientIp(request.headers)}`, 120, 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = jobSchema.parse(await request.json());

    /**
     * Deployment switch. Existing jobs may still report progress or be
     * cancelled while downloads are disabled; only new jobs are refused.
     */
    if (!body.id) {
      const deployment = await getDeploymentSettings();
      if (!deployment.downloadsEnabled) {
        return json(
          { error: 'Downloads are disabled for this deployment.' },
          { status: 403 },
        );
      }
    }

    const id = body.id ?? newId();
    const created = !body.id;

    const job = await upsertDownload(user.profileId, {
      id,
      titleId: body.titleId,
      titleName: body.titleName,
      posterUrl: body.posterUrl,
      renditionId: body.renditionId,
      renditionLabel: body.renditionLabel,
      url: body.url,
      status: body.status,
      bytesTotal: body.bytesTotal,
      bytesDone: body.bytesDone,
      method: body.method,
      error: body.error,
      fileName: body.fileName,
      createdAt: new Date().toISOString(),
    });

    if (body.status === 'completed' && created) {
      const settings = await getSettings(user.profileId);
      if (settings.notifications.downloadComplete) {
        await pushNotification({
          profileId: user.profileId,
          kind: 'download-complete',
          title: `${body.titleName} finished downloading`,
          body: `${body.renditionLabel} is ready to watch offline.`,
          href: '/downloads',
        });
      }
    }

    return json({ job }, { status: created ? 201 : 200 });
  } catch (error) {
    return handleRouteError(error, 'save download job');
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (id) {
      const removed = await removeDownload(user.profileId, id);
      return json({ ok: true, removed });
    }
    const removed = await clearFinishedDownloads(user.profileId);
    return json({ ok: true, removed });
  } catch (error) {
    return handleRouteError(error, 'delete download');
  }
}
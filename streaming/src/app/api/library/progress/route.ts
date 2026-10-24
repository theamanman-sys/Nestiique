import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import { getSettings } from '@/server/db/repository';
import {
  getProgress,
  pushNotification,
  recordHistory,
  removeProgress,
  upsertProgress,
} from '@/server/db/repository';
import { apiError, clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';
import { withIdempotency } from '@/server/idempotency';
import type { LibraryTitleSnapshot } from '@/types/app';

const snapshotSchema = z.object({
  id: z.string().min(1).max(200),
  title: z.string().min(1).max(300),
  kind: z.enum(['movie', 'series']),
  posterUrl: z.string().max(600).nullable(),
  backdropUrl: z.string().max(600).nullable(),
  year: z.number().int().nullable(),
  releaseDate: z.string().max(40).nullable(),
  genres: z.array(z.string().max(60)).max(20),
  runtimeMinutes: z.number().int().nullable(),
  certification: z.string().max(20).nullable(),
  categories: z.array(z.string().max(30)).max(20),
  overview: z.string().max(4000),
});

const bodySchema = z.object({
  titleId: z.string().min(1).max(200),
  positionSeconds: z.number().min(0).max(60 * 60 * 12),
  durationSeconds: z.number().min(0).max(60 * 60 * 24).nullable(),
  episodeId: z.string().max(200).nullable(),
  snapshot: snapshotSchema,
});

const COMPLETION_RATIO = 0.95;
const CONTINUE_MIN_SECONDS = 30;

/** Playback progress: written by the player on a timer and once on unmount. */
export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in to save progress.', 401);

    const limit = rateLimit(`progress:${clientIp(request.headers)}`, 240, 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    // The player writes progress on a timer and once more on unmount. A retry
    // of the same write must not be applied twice — the client sends an
    // `Idempotency-Key` and a repeat replays the first answer.
    const outcome = await withIdempotency(request, `progress:${user.profileId}`, async () => {
      const body = bodySchema.parse(await request.json());
      const settings = await getSettings(user.profileId);

      const duration = body.durationSeconds ?? 0;
      const completed = duration > 0 && body.positionSeconds >= duration * COMPLETION_RATIO;
      const meaningful = body.positionSeconds > CONTINUE_MIN_SECONDS;

      // Read the *previous* position before writing, so the first crossing of
      // the continue-watching threshold is detected rather than compared
      // against itself.
      const before = await getProgress(user.profileId, body.titleId);

      await upsertProgress({
        profileId: user.profileId,
        titleId: body.titleId,
        positionSeconds: body.positionSeconds,
        durationSeconds: body.durationSeconds,
        episodeId: body.episodeId,
        completed,
        snapshot: body.snapshot as LibraryTitleSnapshot,
      });

      if (settings.privacy.saveViewingHistory && meaningful) {
        await recordHistory({
          profileId: user.profileId,
          titleId: body.titleId,
          secondsWatched: body.positionSeconds,
          snapshot: body.snapshot as LibraryTitleSnapshot,
        });
      }

      // A real event: this title just became resumable for the first time.
      const crossedThreshold =
        (before?.positionSeconds ?? 0) <= CONTINUE_MIN_SECONDS &&
        body.positionSeconds > CONTINUE_MIN_SECONDS &&
        !completed;
      if (crossedThreshold && settings.notifications.continueWatching && meaningful) {
        await pushNotification({
          profileId: user.profileId,
          kind: 'continue-watching',
          title: `${body.snapshot.title} added to Continue watching`,
          body: 'Pick up where you left off whenever you are ready.',
          href: `/watch/${encodeURIComponent(body.titleId)}`,
        });
      }

      return { status: 200, body: { ok: true, completed } };
    });

    return json(outcome.body, { status: outcome.status });
  } catch (error) {
    return handleRouteError(error, 'save progress');
  }
}

const deleteSchema = z.object({ titleId: z.string().min(1).max(200) });

export async function DELETE(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return apiError('Sign in first.', 401);
    const body = deleteSchema.parse(await request.json());
    const removed = await removeProgress(user.profileId, body.titleId);
    return json({ ok: true, removed });
  } catch (error) {
    return handleRouteError(error, 'clear progress');
  }
}
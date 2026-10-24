import { z } from 'zod';
import { getSessionUser } from '@/server/auth';
import { pushNotification } from '@/server/db/repository';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

const schema = z.object({
  titleId: z.string().min(1).max(200),
  titleName: z.string().min(1).max(300),
  detail: z.enum(['buffering', 'wrong-video', 'audio', 'subtitles', 'controls', 'other']),
  message: z.string().max(1000).optional(),
});

const LABELS: Record<string, string> = {
  buffering: 'Keeps buffering',
  'wrong-video': 'Wrong title playing',
  audio: 'No sound / wrong audio',
  subtitles: 'Subtitles wrong',
  controls: 'Player controls problem',
  other: 'Something else',
};

/**
 * Playback problem reports.
 *
 * The report is stored against the profile and surfaced in the notification
 * centre. There is no fake "sent to our engineers" claim — nothing leaves this
 * deployment.
 */
export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return json({ error: 'Sign in first.' }, { status: 401 });

    const limit = rateLimit(`report:${clientIp(request.headers)}`, 10, 30 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = schema.parse(await request.json());
    await pushNotification({
      profileId: user.profileId,
      kind: 'playback-report',
      title: `Report filed: ${body.titleName}`,
      body: [LABELS[body.detail], body.message].filter(Boolean).join(' — '),
      href: `/title/${encodeURIComponent(body.titleId)}`,
    });

    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error, 'report playback problem');
  }
}
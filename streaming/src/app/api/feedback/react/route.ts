import { z } from 'zod';
import { getActiveViewer } from '@/server/auth';
import { reactToQuestion } from '@/server/db/feedback';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

const schema = z.object({
  questionId: z.string().min(1),
  reaction: z.enum(['agree', 'disagree', 'unsure']),
});

/**
 * Agree / disagree / unsure on a question.
 *
 * Separate from the vote on purpose: "I want this feature but I doubt it is
 * worth it right now" is a real position, and collapsing it into the vote
 * throws that information away.
 */
export async function POST(request: Request) {
  try {
    const viewer = await getActiveViewer();
    if (!viewer) return json({ error: 'Sign in and pick a profile first.' }, { status: 401 });

    const limit = rateLimit(`react:${clientIp(request.headers)}`, 120, 10 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = schema.parse(await request.json());
    const counts = await reactToQuestion({
      questionId: body.questionId,
      profileId: viewer.profile.id,
      reaction: body.reaction,
    });
    return json(counts);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return json({ error: 'Pick agree, disagree or unsure.' }, { status: 422 });
    }
    return handleRouteError(error, 'reaction');
  }
}
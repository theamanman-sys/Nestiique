import { z } from 'zod';
import { getActiveViewer } from '@/server/auth';
import { applyDecision, castVote, retractVote } from '@/server/db/feedback';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';
import { withIdempotency } from '@/server/idempotency';
import type { VoteResult } from '@/types/app';

const schema = z.object({
  questionId: z.string().min(1),
  optionId: z.string().min(1),
});

/** The answer this endpoint gives, whether the ballot was cast or refused. */
type VoteResponseBody = {
  error?: string;
  ok?: boolean;
  result?: VoteResult;
  applied?: string | null;
};

/**
 * Cast, change or retract one ballot.
 *
 * Voting again on the same question *moves* the vote rather than adding a
 * second one, so the tally always equals the number of distinct profiles who
 * voted.
 */
export async function POST(request: Request) {
  try {
    const viewer = await getActiveViewer();
    if (!viewer) return json({ error: 'Sign in and pick a profile to vote.' }, { status: 401 });

    const limit = rateLimit(`vote:${clientIp(request.headers)}`, 60, 10 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    // A double-click (or a retried request) must count once. The client sends
    // an `Idempotency-Key`; a repeat replays the first answer instead of
    // casting a second ballot.
    const outcome = await withIdempotency(
      request,
      `vote:${viewer.profile.id}`,
      async (): Promise<{ status: number; body: VoteResponseBody }> => {
        const body = schema.parse(await request.json());
        const cast = await castVote({ ...body, profileId: viewer.profile.id });

        if (!cast.ok) return { status: cast.status, body: { error: cast.error } };

        // A question flagged autoApply records its decision the first time votes
        // exist, so the Updates tab reflects the outcome without anyone pressing
        // a second button.
        let applied: string | null = null;
        if (cast.result.autoApply && !cast.result.applied && cast.result.totalVotes >= 3) {
          const decided = await applyDecision(body.questionId);
          if (decided.ok && decided.optionId) applied = decided.optionId;
        }

        return { status: 200, body: { ok: true, result: cast.result, applied } };
      },
    );

    return json(outcome.body, { status: outcome.status });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return json({ error: 'Choose an option first.' }, { status: 422 });
    }
    return handleRouteError(error, 'vote');
  }
}

/** Take your ballot back. */
export async function DELETE(request: Request) {
  try {
    const viewer = await getActiveViewer();
    if (!viewer) return json({ error: 'Sign in to change your vote.' }, { status: 401 });
    const { questionId } = schema.parse(await request.json());
    const removed = await retractVote(questionId, viewer.profile.id);
    if (!removed) return json({ error: 'You had not voted on that.' }, { status: 404 });
    return json({ ok: true });
  } catch (error) {
    if (error instanceof z.ZodError) return json({ error: 'Unknown question.' }, { status: 422 });
    return handleRouteError(error, 'retract vote');
  }
}
import { z } from 'zod';
import { getActiveViewer } from '@/server/auth';
import {
  createVoteQuestion,
  listVoteResults,
  reactionCounts,
  retractVote,
} from '@/server/db/feedback';
import { clientIp, handleRouteError, json, rateLimit, tooManyRequests } from '@/server/http';

const createSchema = z.object({
  kind: z.enum(['feature', 'content', 'design', 'settings']),
  prompt: z.string().trim().min(8).max(200),
  context: z.string().trim().max(600).optional(),
  options: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        detail: z.string().trim().max(240).optional(),
      }),
    )
    .min(2)
    .max(6),
  autoApply: z.boolean().optional(),
});

const retractSchema = z.object({ questionId: z.string().min(1) });

/**
 * Feedback: the questions viewers are asked to settle.
 *
 * A profile is required — every action here is attributable, so anonymous
 * traffic cannot stuff a ballot box.
 */
export async function GET() {
  try {
    const viewer = await getActiveViewer();
    const profileId = viewer?.profile.id ?? null;

    const questions = await listVoteResults(profileId);
    const reactions = Object.fromEntries(
      await Promise.all(
        questions.map(
          async (question) => [question.id, await reactionCounts(question.id, profileId)] as const,
        ),
      ),
    );

    return json(
      { questions, reactions },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return handleRouteError(error, 'feedback');
  }
}

export async function POST(request: Request) {
  try {
    const viewer = await getActiveViewer();
    if (!viewer) {
      return json({ error: 'Sign in and pick a profile to ask a question.' }, { status: 401 });
    }
    const limit = rateLimit(`feedback:${clientIp(request.headers)}`, 10, 60 * 60 * 1000);
    if (!limit.ok) return tooManyRequests(limit.retryAfterSeconds);

    const body = createSchema.parse(await request.json());
    const question = await createVoteQuestion(body);
    const result = await listVoteResults(viewer.profile.id);
    return json({ question, results: result }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return json(
        { error: 'A question needs a prompt of 8–200 characters and between 2 and 6 options.' },
        { status: 422 },
      );
    }
    return handleRouteError(error, 'feedback');
  }
}

/** Retract your own ballot. */
export async function DELETE(request: Request) {
  try {
    const viewer = await getActiveViewer();
    if (!viewer) return json({ error: 'Sign in to change your vote.' }, { status: 401 });
    const body = retractSchema.parse(await request.json());
    const removed = await retractVote(body.questionId, viewer.profile.id);
    if (!removed) return json({ error: 'You had not voted on that.' }, { status: 404 });
    return json({ ok: true, results: await listVoteResults(viewer.profile.id) });
  } catch (error) {
    if (error instanceof z.ZodError) return json({ error: 'Unknown question.' }, { status: 422 });
    return handleRouteError(error, 'retract vote');
  }
}